// DIHASILKAN OTOMATIS oleh scripts/deploy.js, jangan diedit manual.
// Berisi data publik saja (alamat contract, ABI, RPC publik). Tidak ada private key.
export const CONFIG = {
  "appName": "JejakDana",
  "network": "sepolia",
  "networkLabel": "Ethereum Sepolia",
  "chainId": 11155111,
  "address": "0xab3a08a1dcbfC17bF59a93C3Ee63955F30EEF0a3",
  "deployBlock": 12273667,
  "deployTx": "0x4c63db20c9dbaef77a9b590aa4dd02bca6450a50b6c5a6dba499af19a922f09e",
  "rpcUrl": "https://ethereum-sepolia-rpc.publicnode.com",
  "explorerUrl": "https://sepolia.etherscan.io",
  "deployedAt": "2026-12-05T03:55:47.892Z",
  "abi": [
    {
      "type": "constructor",
      "stateMutability": "undefined",
      "payable": false,
      "inputs": []
    },
    {
      "type": "error",
      "name": "AlreadyConfirmed",
      "inputs": [
        {
          "type": "uint256",
          "name": "disbursementId"
        }
      ]
    },
    {
      "type": "error",
      "name": "CampaignClosed",
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId"
        }
      ]
    },
    {
      "type": "error",
      "name": "CampaignNotFound",
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId"
        }
      ]
    },
    {
      "type": "error",
      "name": "DisbursementNotFound",
      "inputs": [
        {
          "type": "uint256",
          "name": "disbursementId"
        }
      ]
    },
    {
      "type": "error",
      "name": "EmptyField",
      "inputs": [
        {
          "type": "string",
          "name": "field"
        }
      ]
    },
    {
      "type": "error",
      "name": "InsufficientBalance",
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId"
        },
        {
          "type": "uint256",
          "name": "requested"
        },
        {
          "type": "uint256",
          "name": "available"
        }
      ]
    },
    {
      "type": "error",
      "name": "MessageTooLong",
      "inputs": [
        {
          "type": "uint256",
          "name": "length"
        },
        {
          "type": "uint256",
          "name": "maxLength"
        }
      ]
    },
    {
      "type": "error",
      "name": "NotManager",
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId"
        },
        {
          "type": "address",
          "name": "caller"
        }
      ]
    },
    {
      "type": "error",
      "name": "NotRecipient",
      "inputs": [
        {
          "type": "uint256",
          "name": "disbursementId"
        },
        {
          "type": "address",
          "name": "caller"
        }
      ]
    },
    {
      "type": "error",
      "name": "OwnableInvalidOwner",
      "inputs": [
        {
          "type": "address",
          "name": "owner"
        }
      ]
    },
    {
      "type": "error",
      "name": "OwnableUnauthorizedAccount",
      "inputs": [
        {
          "type": "address",
          "name": "account"
        }
      ]
    },
    {
      "type": "error",
      "name": "RecipientNotVerified",
      "inputs": [
        {
          "type": "address",
          "name": "recipient"
        }
      ]
    },
    {
      "type": "error",
      "name": "ReentrancyGuardReentrantCall",
      "inputs": []
    },
    {
      "type": "error",
      "name": "RenounceDisabled",
      "inputs": []
    },
    {
      "type": "error",
      "name": "TransferFailed",
      "inputs": []
    },
    {
      "type": "error",
      "name": "ZeroAddress",
      "inputs": []
    },
    {
      "type": "error",
      "name": "ZeroAmount",
      "inputs": []
    },
    {
      "type": "event",
      "anonymous": false,
      "name": "CampaignCreated",
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId",
          "indexed": true
        },
        {
          "type": "string",
          "name": "title",
          "indexed": false
        },
        {
          "type": "string",
          "name": "region",
          "indexed": false
        },
        {
          "type": "address",
          "name": "manager",
          "indexed": true
        }
      ]
    },
    {
      "type": "event",
      "anonymous": false,
      "name": "CampaignStatusChanged",
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId",
          "indexed": true
        },
        {
          "type": "bool",
          "name": "open",
          "indexed": false
        }
      ]
    },
    {
      "type": "event",
      "anonymous": false,
      "name": "DonationReceived",
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId",
          "indexed": true
        },
        {
          "type": "address",
          "name": "donor",
          "indexed": true
        },
        {
          "type": "uint256",
          "name": "amount",
          "indexed": false
        },
        {
          "type": "string",
          "name": "message",
          "indexed": false
        }
      ]
    },
    {
      "type": "event",
      "anonymous": false,
      "name": "FundsDisbursed",
      "inputs": [
        {
          "type": "uint256",
          "name": "disbursementId",
          "indexed": true
        },
        {
          "type": "uint256",
          "name": "campaignId",
          "indexed": true
        },
        {
          "type": "address",
          "name": "recipient",
          "indexed": true
        },
        {
          "type": "uint256",
          "name": "amount",
          "indexed": false
        },
        {
          "type": "string",
          "name": "purpose",
          "indexed": false
        },
        {
          "type": "bytes32",
          "name": "proofHash",
          "indexed": false
        }
      ]
    },
    {
      "type": "event",
      "anonymous": false,
      "name": "ManagerChanged",
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId",
          "indexed": true
        },
        {
          "type": "address",
          "name": "previousManager",
          "indexed": true
        },
        {
          "type": "address",
          "name": "newManager",
          "indexed": true
        }
      ]
    },
    {
      "type": "event",
      "anonymous": false,
      "name": "OwnershipTransferred",
      "inputs": [
        {
          "type": "address",
          "name": "previousOwner",
          "indexed": true
        },
        {
          "type": "address",
          "name": "newOwner",
          "indexed": true
        }
      ]
    },
    {
      "type": "event",
      "anonymous": false,
      "name": "ReceiptConfirmed",
      "inputs": [
        {
          "type": "uint256",
          "name": "disbursementId",
          "indexed": true
        },
        {
          "type": "address",
          "name": "recipient",
          "indexed": true
        },
        {
          "type": "string",
          "name": "note",
          "indexed": false
        }
      ]
    },
    {
      "type": "event",
      "anonymous": false,
      "name": "RecipientRegistered",
      "inputs": [
        {
          "type": "address",
          "name": "recipient",
          "indexed": true
        },
        {
          "type": "string",
          "name": "name",
          "indexed": false
        },
        {
          "type": "uint8",
          "name": "role",
          "indexed": false
        },
        {
          "type": "string",
          "name": "region",
          "indexed": false
        }
      ]
    },
    {
      "type": "event",
      "anonymous": false,
      "name": "RecipientRevoked",
      "inputs": [
        {
          "type": "address",
          "name": "recipient",
          "indexed": true
        }
      ]
    },
    {
      "type": "function",
      "name": "MAX_MESSAGE_BYTES",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [],
      "outputs": [
        {
          "type": "uint256",
          "name": ""
        }
      ]
    },
    {
      "type": "function",
      "name": "availableBalance",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId"
        }
      ],
      "outputs": [
        {
          "type": "uint256",
          "name": ""
        }
      ]
    },
    {
      "type": "function",
      "name": "campaignCount",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [],
      "outputs": [
        {
          "type": "uint256",
          "name": ""
        }
      ]
    },
    {
      "type": "function",
      "name": "confirmReceipt",
      "constant": false,
      "payable": false,
      "inputs": [
        {
          "type": "uint256",
          "name": "disbursementId"
        },
        {
          "type": "string",
          "name": "note"
        }
      ],
      "outputs": []
    },
    {
      "type": "function",
      "name": "createCampaign",
      "constant": false,
      "payable": false,
      "inputs": [
        {
          "type": "string",
          "name": "title"
        },
        {
          "type": "string",
          "name": "region"
        },
        {
          "type": "string",
          "name": "metadataURI"
        },
        {
          "type": "bytes32",
          "name": "metadataHash"
        },
        {
          "type": "address",
          "name": "manager"
        }
      ],
      "outputs": [
        {
          "type": "uint256",
          "name": "campaignId"
        }
      ]
    },
    {
      "type": "function",
      "name": "disburse",
      "constant": false,
      "payable": false,
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId"
        },
        {
          "type": "address",
          "name": "recipient"
        },
        {
          "type": "uint256",
          "name": "amount"
        },
        {
          "type": "string",
          "name": "purpose"
        },
        {
          "type": "string",
          "name": "proofURI"
        },
        {
          "type": "bytes32",
          "name": "proofHash"
        }
      ],
      "outputs": [
        {
          "type": "uint256",
          "name": "disbursementId"
        }
      ]
    },
    {
      "type": "function",
      "name": "disbursementCount",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [],
      "outputs": [
        {
          "type": "uint256",
          "name": ""
        }
      ]
    },
    {
      "type": "function",
      "name": "donate",
      "constant": false,
      "stateMutability": "payable",
      "payable": true,
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId"
        },
        {
          "type": "string",
          "name": "message"
        }
      ],
      "outputs": []
    },
    {
      "type": "function",
      "name": "donationCount",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId"
        }
      ],
      "outputs": [
        {
          "type": "uint256",
          "name": ""
        }
      ]
    },
    {
      "type": "function",
      "name": "donorTotals",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [
        {
          "type": "uint256",
          "name": ""
        },
        {
          "type": "address",
          "name": ""
        }
      ],
      "outputs": [
        {
          "type": "uint256",
          "name": ""
        }
      ]
    },
    {
      "type": "function",
      "name": "getAllCampaigns",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [],
      "outputs": [
        {
          "type": "tuple[]",
          "name": "",
          "components": [
            {
              "type": "string",
              "name": "title"
            },
            {
              "type": "string",
              "name": "region"
            },
            {
              "type": "string",
              "name": "metadataURI"
            },
            {
              "type": "bytes32",
              "name": "metadataHash"
            },
            {
              "type": "address",
              "name": "manager"
            },
            {
              "type": "uint256",
              "name": "totalDonated"
            },
            {
              "type": "uint256",
              "name": "totalDisbursed"
            },
            {
              "type": "uint256",
              "name": "donorCount"
            },
            {
              "type": "uint64",
              "name": "createdAt"
            },
            {
              "type": "bool",
              "name": "open"
            }
          ]
        }
      ]
    },
    {
      "type": "function",
      "name": "getCampaign",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId"
        }
      ],
      "outputs": [
        {
          "type": "tuple",
          "name": "",
          "components": [
            {
              "type": "string",
              "name": "title"
            },
            {
              "type": "string",
              "name": "region"
            },
            {
              "type": "string",
              "name": "metadataURI"
            },
            {
              "type": "bytes32",
              "name": "metadataHash"
            },
            {
              "type": "address",
              "name": "manager"
            },
            {
              "type": "uint256",
              "name": "totalDonated"
            },
            {
              "type": "uint256",
              "name": "totalDisbursed"
            },
            {
              "type": "uint256",
              "name": "donorCount"
            },
            {
              "type": "uint64",
              "name": "createdAt"
            },
            {
              "type": "bool",
              "name": "open"
            }
          ]
        }
      ]
    },
    {
      "type": "function",
      "name": "getCampaignDisbursementIds",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId"
        }
      ],
      "outputs": [
        {
          "type": "uint256[]",
          "name": ""
        }
      ]
    },
    {
      "type": "function",
      "name": "getCampaignDisbursements",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId"
        }
      ],
      "outputs": [
        {
          "type": "tuple[]",
          "name": "",
          "components": [
            {
              "type": "uint256",
              "name": "campaignId"
            },
            {
              "type": "address",
              "name": "recipient"
            },
            {
              "type": "uint64",
              "name": "timestamp"
            },
            {
              "type": "uint32",
              "name": "blockNumber"
            },
            {
              "type": "uint256",
              "name": "amount"
            },
            {
              "type": "string",
              "name": "purpose"
            },
            {
              "type": "string",
              "name": "proofURI"
            },
            {
              "type": "bytes32",
              "name": "proofHash"
            },
            {
              "type": "bool",
              "name": "confirmed"
            },
            {
              "type": "uint64",
              "name": "confirmedAt"
            },
            {
              "type": "uint32",
              "name": "confirmedBlock"
            },
            {
              "type": "string",
              "name": "confirmationNote"
            }
          ]
        }
      ]
    },
    {
      "type": "function",
      "name": "getDisbursement",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [
        {
          "type": "uint256",
          "name": "disbursementId"
        }
      ],
      "outputs": [
        {
          "type": "tuple",
          "name": "",
          "components": [
            {
              "type": "uint256",
              "name": "campaignId"
            },
            {
              "type": "address",
              "name": "recipient"
            },
            {
              "type": "uint64",
              "name": "timestamp"
            },
            {
              "type": "uint32",
              "name": "blockNumber"
            },
            {
              "type": "uint256",
              "name": "amount"
            },
            {
              "type": "string",
              "name": "purpose"
            },
            {
              "type": "string",
              "name": "proofURI"
            },
            {
              "type": "bytes32",
              "name": "proofHash"
            },
            {
              "type": "bool",
              "name": "confirmed"
            },
            {
              "type": "uint64",
              "name": "confirmedAt"
            },
            {
              "type": "uint32",
              "name": "confirmedBlock"
            },
            {
              "type": "string",
              "name": "confirmationNote"
            }
          ]
        }
      ]
    },
    {
      "type": "function",
      "name": "getDonations",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId"
        },
        {
          "type": "uint256",
          "name": "offset"
        },
        {
          "type": "uint256",
          "name": "limit"
        }
      ],
      "outputs": [
        {
          "type": "tuple[]",
          "name": "page",
          "components": [
            {
              "type": "address",
              "name": "donor"
            },
            {
              "type": "uint64",
              "name": "timestamp"
            },
            {
              "type": "uint32",
              "name": "blockNumber"
            },
            {
              "type": "uint256",
              "name": "amount"
            },
            {
              "type": "string",
              "name": "message"
            }
          ]
        }
      ]
    },
    {
      "type": "function",
      "name": "getDonorCampaigns",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [
        {
          "type": "address",
          "name": "donor"
        }
      ],
      "outputs": [
        {
          "type": "uint256[]",
          "name": ""
        }
      ]
    },
    {
      "type": "function",
      "name": "getRecipient",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [
        {
          "type": "address",
          "name": "account"
        }
      ],
      "outputs": [
        {
          "type": "tuple",
          "name": "",
          "components": [
            {
              "type": "string",
              "name": "name"
            },
            {
              "type": "uint8",
              "name": "role"
            },
            {
              "type": "string",
              "name": "region"
            },
            {
              "type": "bool",
              "name": "verified"
            },
            {
              "type": "uint64",
              "name": "verifiedAt"
            }
          ]
        }
      ]
    },
    {
      "type": "function",
      "name": "getRecipientDisbursementIds",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [
        {
          "type": "address",
          "name": "account"
        }
      ],
      "outputs": [
        {
          "type": "uint256[]",
          "name": ""
        }
      ]
    },
    {
      "type": "function",
      "name": "getRecipientDisbursements",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [
        {
          "type": "address",
          "name": "account"
        }
      ],
      "outputs": [
        {
          "type": "tuple[]",
          "name": "",
          "components": [
            {
              "type": "uint256",
              "name": "campaignId"
            },
            {
              "type": "address",
              "name": "recipient"
            },
            {
              "type": "uint64",
              "name": "timestamp"
            },
            {
              "type": "uint32",
              "name": "blockNumber"
            },
            {
              "type": "uint256",
              "name": "amount"
            },
            {
              "type": "string",
              "name": "purpose"
            },
            {
              "type": "string",
              "name": "proofURI"
            },
            {
              "type": "bytes32",
              "name": "proofHash"
            },
            {
              "type": "bool",
              "name": "confirmed"
            },
            {
              "type": "uint64",
              "name": "confirmedAt"
            },
            {
              "type": "uint32",
              "name": "confirmedBlock"
            },
            {
              "type": "string",
              "name": "confirmationNote"
            }
          ]
        }
      ]
    },
    {
      "type": "function",
      "name": "getRecipientList",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [],
      "outputs": [
        {
          "type": "address[]",
          "name": ""
        }
      ]
    },
    {
      "type": "function",
      "name": "owner",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [],
      "outputs": [
        {
          "type": "address",
          "name": ""
        }
      ]
    },
    {
      "type": "function",
      "name": "recipientTotalReceived",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [
        {
          "type": "address",
          "name": ""
        }
      ],
      "outputs": [
        {
          "type": "uint256",
          "name": ""
        }
      ]
    },
    {
      "type": "function",
      "name": "registerRecipient",
      "constant": false,
      "payable": false,
      "inputs": [
        {
          "type": "address",
          "name": "account"
        },
        {
          "type": "string",
          "name": "name"
        },
        {
          "type": "uint8",
          "name": "role"
        },
        {
          "type": "string",
          "name": "region"
        }
      ],
      "outputs": []
    },
    {
      "type": "function",
      "name": "renounceOwnership",
      "constant": true,
      "stateMutability": "view",
      "payable": false,
      "inputs": [],
      "outputs": []
    },
    {
      "type": "function",
      "name": "revokeRecipient",
      "constant": false,
      "payable": false,
      "inputs": [
        {
          "type": "address",
          "name": "account"
        }
      ],
      "outputs": []
    },
    {
      "type": "function",
      "name": "setCampaignManager",
      "constant": false,
      "payable": false,
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId"
        },
        {
          "type": "address",
          "name": "newManager"
        }
      ],
      "outputs": []
    },
    {
      "type": "function",
      "name": "setCampaignOpen",
      "constant": false,
      "payable": false,
      "inputs": [
        {
          "type": "uint256",
          "name": "campaignId"
        },
        {
          "type": "bool",
          "name": "open"
        }
      ],
      "outputs": []
    },
    {
      "type": "function",
      "name": "transferOwnership",
      "constant": false,
      "payable": false,
      "inputs": [
        {
          "type": "address",
          "name": "newOwner"
        }
      ],
      "outputs": []
    }
  ]
};
