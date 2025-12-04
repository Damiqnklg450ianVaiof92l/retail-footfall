// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, euint32, euint64 } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract EncryptedFootfallAnalysis is SepoliaConfig {

    struct EncryptedFootfallData {
        uint256 id;
        euint32 encryptedWifiCount;
        euint32 encryptedCameraCount;
        euint64 encryptedDwellTime;
        uint256 timestamp;
    }

    struct DecryptedFootfallData {
        uint32 wifiCount;
        uint32 cameraCount;
        uint64 dwellTime;
        bool isDecrypted;
    }

    uint256 public dataCount;
    mapping(uint256 => EncryptedFootfallData) public encryptedData;
    mapping(uint256 => DecryptedFootfallData) public decryptedData;

    mapping(string => euint32) private encryptedStoreFootfall;
    string[] private storeList;

    mapping(uint256 => uint256) private decryptionRequests;

    event FootfallSubmitted(uint256 indexed id, uint256 timestamp);
    event DecryptionRequested(uint256 indexed id);
    event FootfallDecrypted(uint256 indexed id);

    modifier onlyDataOwner(uint256 dataId) {
        _;
    }

    function submitEncryptedFootfall(
        euint32 encryptedWifiCount,
        euint32 encryptedCameraCount,
        euint64 encryptedDwellTime
    ) public {
        dataCount += 1;
        uint256 newId = dataCount;

        encryptedData[newId] = EncryptedFootfallData({
            id: newId,
            encryptedWifiCount: encryptedWifiCount,
            encryptedCameraCount: encryptedCameraCount,
            encryptedDwellTime: encryptedDwellTime,
            timestamp: block.timestamp
        });

        decryptedData[newId] = DecryptedFootfallData({
            wifiCount: 0,
            cameraCount: 0,
            dwellTime: 0,
            isDecrypted: false
        });

        emit FootfallSubmitted(newId, block.timestamp);
    }

    function requestFootfallDecryption(uint256 dataId) public onlyDataOwner(dataId) {
        EncryptedFootfallData storage fData = encryptedData[dataId];
        require(!decryptedData[dataId].isDecrypted, "Already decrypted");

        bytes32[] memory ciphertexts = new bytes32[](3);
        ciphertexts[0] = FHE.toBytes32(fData.encryptedWifiCount);
        ciphertexts[1] = FHE.toBytes32(fData.encryptedCameraCount);
        ciphertexts[2] = FHE.toBytes32(fData.encryptedDwellTime);

        uint256 reqId = FHE.requestDecryption(ciphertexts, this.decryptFootfall.selector);
        decryptionRequests[reqId] = dataId;

        emit DecryptionRequested(dataId);
    }

    function decryptFootfall(uint256 requestId, bytes memory cleartexts, bytes memory proof) public {
        uint256 dataId = decryptionRequests[requestId];
        require(dataId != 0, "Invalid request");

        FHE.checkSignatures(requestId, cleartexts, proof);

        uint[] memory results = abi.decode(cleartexts, (uint[]));

        DecryptedFootfallData storage dData = decryptedData[dataId];
        dData.wifiCount = uint32(results[0]);
        dData.cameraCount = uint32(results[1]);
        dData.dwellTime = uint64(results[2]);
        dData.isDecrypted = true;

        emit FootfallDecrypted(dataId);
    }

    function getDecryptedFootfall(uint256 dataId) public view returns (uint32 wifiCount, uint32 cameraCount, uint64 dwellTime, bool isDecrypted) {
        DecryptedFootfallData storage dData = decryptedData[dataId];
        return (dData.wifiCount, dData.cameraCount, dData.dwellTime, dData.isDecrypted);
    }

    function updateStoreFootfall(string memory storeName, euint32 encryptedCount) public {
        if(FHE.isInitialized(encryptedStoreFootfall[storeName]) == false) {
            encryptedStoreFootfall[storeName] = FHE.asEuint32(0);
            storeList.push(storeName);
        }
        encryptedStoreFootfall[storeName] = FHE.add(encryptedStoreFootfall[storeName], encryptedCount);
    }

    function requestStoreFootfallDecryption(string memory storeName) public {
        euint32 encryptedCount = encryptedStoreFootfall[storeName];
        require(FHE.isInitialized(encryptedCount), "Store not found");

        bytes32[] memory ciphertexts = new bytes32[](1);
        ciphertexts[0] = FHE.toBytes32(encryptedCount);

        uint256 reqId = FHE.requestDecryption(ciphertexts, this.decryptStoreFootfall.selector);
        decryptionRequests[reqId] = uint256(keccak256(abi.encodePacked(storeName)));
    }

    function decryptStoreFootfall(uint256 requestId, bytes memory cleartexts, bytes memory proof) public {
        uint256 storeHash = decryptionRequests[requestId];
        string memory storeName = getStoreFromHash(storeHash);

        FHE.checkSignatures(requestId, cleartexts, proof);

        uint32 count = abi.decode(cleartexts, (uint32));
        // Handle decrypted store footfall count as needed
    }

    function getStoreFromHash(uint256 hash) private view returns (string memory) {
        for(uint i = 0; i < storeList.length; i++) {
            if(uint256(keccak256(abi.encodePacked(storeList[i]))) == hash){
                return storeList[i];
            }
        }
        revert("Store not found");
    }
}
