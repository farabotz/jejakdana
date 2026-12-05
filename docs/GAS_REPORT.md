# Laporan Gas JejakDana

Dihasilkan otomatis oleh `npm run gas` pada 2026-12-04.
Angka gas berasal dari seluruh test di `test/JejakDana.test.js` (Hardhat Network, optimizer 200 runs).
Kolom biaya (USD) kosong karena tidak memakai API harga; untuk Sepolia ETH tidak bernilai uang.

## Methods
| **Symbol** | **Meaning**                                                                              |
| :--------: | :--------------------------------------------------------------------------------------- |
|    **◯**   | Execution gas for this method does not include intrinsic gas overhead                    |
|    **△**   | Cost was non-zero but below the precision setting for the currency display (see options) |

|                             |     Min |     Max |     Avg | Calls | usd avg |
| :-------------------------- | ------: | ------: | ------: | ----: | ------: |
| **JejakDana**               |         |         |         |       |         |
|        *confirmReceipt*     |  74,052 |  74,352 |  74,172 |     5 |       - |
|        *createCampaign*     | 129,051 | 186,729 | 153,277 |    16 |       - |
|        *disburse*           | 232,995 | 324,235 | 262,044 |    43 |       - |
|        *donate*             |  92,285 | 324,749 | 158,447 |    55 |       - |
|        *registerRecipient*  |  47,159 | 168,439 | 160,011 |    17 |       - |
|        *revokeRecipient*    |       - |       - |  30,474 |     4 |       - |
|        *setCampaignManager* |  33,789 |  33,801 |  33,792 |     4 |       - |
|        *setCampaignOpen*    |  32,779 |  32,791 |  32,783 |     6 |       - |

## Deployments
|               | Min | Max  |       Avg | Block % | usd avg |
| :------------ | --: | ---: | --------: | ------: | ------: |
| **JejakDana** |   - |    - | 2,949,444 |   4.9 % |       - |

## Solidity and Network Config
| **Settings**        | **Value**  |
| ------------------- | ---------- |
| Solidity: version   | 0.8.28     |
| Solidity: optimized | true       |
| Solidity: runs      | 200        |
| Solidity: viaIR     | false      |
| Block Limit         | 60,000,000 |
| Gas Price           | -          |
| Token Price         | -          |
| Network             | ETHEREUM   |
| Toolchain           | hardhat    |

