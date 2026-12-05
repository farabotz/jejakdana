// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title JejakDana — donasi transparan untuk penyintas kebakaran hutan dan lahan (karhutla)
/// @notice Semua aliran dana tercatat on-chain:
///         Donatur -> Kampanye -> Penerima terverifikasi -> Bukti penyaluran -> Konfirmasi penerima.
/// @dev Tidak ada target dana, deadline, refund, receive(), fallback(), atau fungsi penarikan admin.
///      Satu-satunya jalan keluar ETH adalah disburse() ke penerima yang diverifikasi admin.
///      Invariant: address(this).balance == sum(totalDonated - totalDisbursed) semua kampanye.
contract JejakDana is Ownable, ReentrancyGuard {
    // ------------------------------------------------------------------
    // Tipe data
    // ------------------------------------------------------------------

    enum RecipientRole {
        Posko,
        Relawan,
        Vendor,
        Penyintas,
        Lembaga
    }

    struct Campaign {
        string title;
        string region;
        string metadataURI;
        bytes32 metadataHash;
        address manager;
        uint256 totalDonated;
        uint256 totalDisbursed;
        uint256 donorCount;
        uint64 createdAt;
        bool open; // false = tidak menerima donasi baru; sisa dana tetap bisa disalurkan
    }

    struct Recipient {
        string name;
        RecipientRole role;
        string region;
        bool verified;
        uint64 verifiedAt;
    }

    /// @dev donor, timestamp, dan blockNumber dikemas dalam satu slot storage.
    ///      blockNumber dipakai frontend untuk mencari hash transaksi tanpa memindai seluruh log.
    struct Donation {
        address donor;
        uint64 timestamp;
        uint32 blockNumber;
        uint256 amount;
        string message;
    }

    struct Disbursement {
        uint256 campaignId;
        address recipient;
        uint64 timestamp;
        uint32 blockNumber;
        uint256 amount;
        string purpose;
        string proofURI;
        bytes32 proofHash;
        bool confirmed;
        uint64 confirmedAt;
        uint32 confirmedBlock;
        string confirmationNote;
    }

    // ------------------------------------------------------------------
    // Konstanta dan storage
    // ------------------------------------------------------------------

    uint256 public constant MAX_MESSAGE_BYTES = 140;

    Campaign[] private _campaigns;
    mapping(address => Recipient) private _recipients;
    mapping(address => bool) private _recipientListed;
    address[] private _recipientList;
    mapping(uint256 => Donation[]) private _donations;
    mapping(uint256 => mapping(address => uint256)) public donorTotals;
    Disbursement[] private _disbursements;
    mapping(uint256 => uint256[]) private _campaignDisbursementIds;
    mapping(address => uint256[]) private _recipientDisbursementIds;
    mapping(address => uint256[]) private _donorCampaigns;
    mapping(address => uint256) public recipientTotalReceived;

    // ------------------------------------------------------------------
    // Event
    // ------------------------------------------------------------------

    event CampaignCreated(uint256 indexed campaignId, string title, string region, address indexed manager);
    event CampaignStatusChanged(uint256 indexed campaignId, bool open);
    event ManagerChanged(uint256 indexed campaignId, address indexed previousManager, address indexed newManager);
    event RecipientRegistered(address indexed recipient, string name, RecipientRole role, string region);
    event RecipientRevoked(address indexed recipient);
    event DonationReceived(uint256 indexed campaignId, address indexed donor, uint256 amount, string message);
    event FundsDisbursed(
        uint256 indexed disbursementId,
        uint256 indexed campaignId,
        address indexed recipient,
        uint256 amount,
        string purpose,
        bytes32 proofHash
    );
    event ReceiptConfirmed(uint256 indexed disbursementId, address indexed recipient, string note);

    // ------------------------------------------------------------------
    // Custom error
    // ------------------------------------------------------------------

    error CampaignNotFound(uint256 campaignId);
    error CampaignClosed(uint256 campaignId);
    error NotManager(uint256 campaignId, address caller);
    error RecipientNotVerified(address recipient);
    error InsufficientBalance(uint256 campaignId, uint256 requested, uint256 available);
    error DisbursementNotFound(uint256 disbursementId);
    error AlreadyConfirmed(uint256 disbursementId);
    error NotRecipient(uint256 disbursementId, address caller);
    error EmptyField(string field);
    error ZeroAmount();
    error ZeroAddress();
    error MessageTooLong(uint256 length, uint256 maxLength);
    error TransferFailed();
    error RenounceDisabled();

    // ------------------------------------------------------------------
    // Modifier
    // ------------------------------------------------------------------

    modifier campaignExists(uint256 campaignId) {
        if (campaignId >= _campaigns.length) revert CampaignNotFound(campaignId);
        _;
    }

    constructor() Ownable(msg.sender) {}

    // ------------------------------------------------------------------
    // Admin
    // ------------------------------------------------------------------

    function createCampaign(
        string calldata title,
        string calldata region,
        string calldata metadataURI,
        bytes32 metadataHash,
        address manager
    ) external onlyOwner returns (uint256 campaignId) {
        if (bytes(title).length == 0) revert EmptyField("title");
        if (bytes(region).length == 0) revert EmptyField("region");
        if (manager == address(0)) revert ZeroAddress();

        campaignId = _campaigns.length;
        Campaign storage c = _campaigns.push();
        c.title = title;
        c.region = region;
        c.metadataURI = metadataURI;
        c.metadataHash = metadataHash;
        c.manager = manager;
        c.createdAt = uint64(block.timestamp);
        c.open = true;

        emit CampaignCreated(campaignId, title, region, manager);
    }

    function setCampaignOpen(uint256 campaignId, bool open) external onlyOwner campaignExists(campaignId) {
        _campaigns[campaignId].open = open;
        emit CampaignStatusChanged(campaignId, open);
    }

    function setCampaignManager(uint256 campaignId, address newManager)
        external
        onlyOwner
        campaignExists(campaignId)
    {
        if (newManager == address(0)) revert ZeroAddress();
        address previous = _campaigns[campaignId].manager;
        _campaigns[campaignId].manager = newManager;
        emit ManagerChanged(campaignId, previous, newManager);
    }

    /// @notice Mendaftarkan (atau memperbarui data) penerima dan langsung menandainya terverifikasi.
    function registerRecipient(address account, string calldata name, RecipientRole role, string calldata region)
        external
        onlyOwner
    {
        if (account == address(0)) revert ZeroAddress();
        if (bytes(name).length == 0) revert EmptyField("name");
        if (bytes(region).length == 0) revert EmptyField("region");

        Recipient storage r = _recipients[account];
        r.name = name;
        r.role = role;
        r.region = region;
        r.verified = true;
        r.verifiedAt = uint64(block.timestamp);

        if (!_recipientListed[account]) {
            _recipientListed[account] = true;
            _recipientList.push(account);
        }

        emit RecipientRegistered(account, name, role, region);
    }

    /// @notice Mencabut verifikasi. Riwayat penyaluran dan data penerima tetap tersimpan.
    function revokeRecipient(address account) external onlyOwner {
        if (!_recipients[account].verified) revert RecipientNotVerified(account);
        _recipients[account].verified = false;
        emit RecipientRevoked(account);
    }

    /// @dev Pelepasan kepemilikan dimatikan agar kampanye selalu punya admin yang bisa mengganti pengelola.
    function renounceOwnership() public view override onlyOwner {
        revert RenounceDisabled();
    }

    // ------------------------------------------------------------------
    // Donatur
    // ------------------------------------------------------------------

    function donate(uint256 campaignId, string calldata message) external payable campaignExists(campaignId) {
        Campaign storage c = _campaigns[campaignId];
        if (!c.open) revert CampaignClosed(campaignId);
        if (msg.value == 0) revert ZeroAmount();
        if (bytes(message).length > MAX_MESSAGE_BYTES) {
            revert MessageTooLong(bytes(message).length, MAX_MESSAGE_BYTES);
        }

        if (donorTotals[campaignId][msg.sender] == 0) {
            c.donorCount += 1;
            _donorCampaigns[msg.sender].push(campaignId);
        }
        donorTotals[campaignId][msg.sender] += msg.value;
        c.totalDonated += msg.value;

        _donations[campaignId].push(
            Donation({
                donor: msg.sender,
                timestamp: uint64(block.timestamp),
                blockNumber: uint32(block.number),
                amount: msg.value,
                message: message
            })
        );

        emit DonationReceived(campaignId, msg.sender, msg.value, message);
    }

    // ------------------------------------------------------------------
    // Pengelola kampanye
    // ------------------------------------------------------------------

    /// @notice Menyalurkan dana kampanye ke penerima terverifikasi, wajib dengan tujuan dan bukti.
    /// @dev Checks-Effects-Interactions + nonReentrant. Transfer memakai call dan revert jika gagal.
    function disburse(
        uint256 campaignId,
        address recipient,
        uint256 amount,
        string calldata purpose,
        string calldata proofURI,
        bytes32 proofHash
    ) external nonReentrant campaignExists(campaignId) returns (uint256 disbursementId) {
        // Checks
        Campaign storage c = _campaigns[campaignId];
        if (msg.sender != c.manager) revert NotManager(campaignId, msg.sender);
        if (!_recipients[recipient].verified) revert RecipientNotVerified(recipient);
        if (amount == 0) revert ZeroAmount();
        uint256 available = c.totalDonated - c.totalDisbursed;
        if (amount > available) revert InsufficientBalance(campaignId, amount, available);
        if (bytes(purpose).length == 0) revert EmptyField("purpose");
        if (bytes(proofURI).length == 0) revert EmptyField("proofURI");
        if (proofHash == bytes32(0)) revert EmptyField("proofHash");

        // Effects
        c.totalDisbursed += amount;
        disbursementId = _disbursements.length;
        Disbursement storage d = _disbursements.push();
        d.campaignId = campaignId;
        d.recipient = recipient;
        d.timestamp = uint64(block.timestamp);
        d.blockNumber = uint32(block.number);
        d.amount = amount;
        d.purpose = purpose;
        d.proofURI = proofURI;
        d.proofHash = proofHash;
        _campaignDisbursementIds[campaignId].push(disbursementId);
        _recipientDisbursementIds[recipient].push(disbursementId);
        recipientTotalReceived[recipient] += amount;

        emit FundsDisbursed(disbursementId, campaignId, recipient, amount, purpose, proofHash);

        // Interactions
        (bool ok,) = payable(recipient).call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    // ------------------------------------------------------------------
    // Penerima
    // ------------------------------------------------------------------

    function confirmReceipt(uint256 disbursementId, string calldata note) external {
        if (disbursementId >= _disbursements.length) revert DisbursementNotFound(disbursementId);
        Disbursement storage d = _disbursements[disbursementId];
        if (msg.sender != d.recipient) revert NotRecipient(disbursementId, msg.sender);
        if (d.confirmed) revert AlreadyConfirmed(disbursementId);

        d.confirmed = true;
        d.confirmedAt = uint64(block.timestamp);
        d.confirmedBlock = uint32(block.number);
        d.confirmationNote = note;

        emit ReceiptConfirmed(disbursementId, msg.sender, note);
    }

    // ------------------------------------------------------------------
    // View (publik, tanpa wallet)
    // ------------------------------------------------------------------

    function campaignCount() external view returns (uint256) {
        return _campaigns.length;
    }

    function getCampaign(uint256 campaignId) external view campaignExists(campaignId) returns (Campaign memory) {
        return _campaigns[campaignId];
    }

    function getAllCampaigns() external view returns (Campaign[] memory) {
        return _campaigns;
    }

    function availableBalance(uint256 campaignId) public view campaignExists(campaignId) returns (uint256) {
        Campaign storage c = _campaigns[campaignId];
        return c.totalDonated - c.totalDisbursed;
    }

    function donationCount(uint256 campaignId) external view campaignExists(campaignId) returns (uint256) {
        return _donations[campaignId].length;
    }

    /// @notice Donasi kampanye dengan paginasi agar aman untuk RPC publik.
    function getDonations(uint256 campaignId, uint256 offset, uint256 limit)
        external
        view
        campaignExists(campaignId)
        returns (Donation[] memory page)
    {
        Donation[] storage all = _donations[campaignId];
        if (offset >= all.length) return new Donation[](0);
        uint256 end = offset + limit;
        if (end > all.length) end = all.length;
        page = new Donation[](end - offset);
        for (uint256 i = offset; i < end; i++) {
            page[i - offset] = all[i];
        }
    }

    function disbursementCount() external view returns (uint256) {
        return _disbursements.length;
    }

    function getDisbursement(uint256 disbursementId) external view returns (Disbursement memory) {
        if (disbursementId >= _disbursements.length) revert DisbursementNotFound(disbursementId);
        return _disbursements[disbursementId];
    }

    function getCampaignDisbursementIds(uint256 campaignId)
        external
        view
        campaignExists(campaignId)
        returns (uint256[] memory)
    {
        return _campaignDisbursementIds[campaignId];
    }

    function getCampaignDisbursements(uint256 campaignId)
        external
        view
        campaignExists(campaignId)
        returns (Disbursement[] memory)
    {
        return _collect(_campaignDisbursementIds[campaignId]);
    }

    function getRecipientDisbursementIds(address account) external view returns (uint256[] memory) {
        return _recipientDisbursementIds[account];
    }

    function getRecipientDisbursements(address account) external view returns (Disbursement[] memory) {
        return _collect(_recipientDisbursementIds[account]);
    }

    function getRecipient(address account) external view returns (Recipient memory) {
        return _recipients[account];
    }

    function getRecipientList() external view returns (address[] memory) {
        return _recipientList;
    }

    function getDonorCampaigns(address donor) external view returns (uint256[] memory) {
        return _donorCampaigns[donor];
    }

    function _collect(uint256[] storage ids) private view returns (Disbursement[] memory items) {
        items = new Disbursement[](ids.length);
        for (uint256 i = 0; i < ids.length; i++) {
            items[i] = _disbursements[ids[i]];
        }
    }
}
