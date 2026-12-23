// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControlDefaultAdminRules} from
    "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

/**
 * @title FrostBoundRegistry
 * @notice Publishes Merkle roots of batches of game records. It holds no
 * funds and no tokens, knows nothing about players, and a batch can never be
 * changed once written.
 *
 * A leaf is keccak256(bytes.concat(keccak256(abi.encode(record)))), as built
 * by OpenZeppelin's StandardMerkleTree. Leaves are built off chain.
 */
contract FrostBoundRegistry is AccessControlDefaultAdminRules, Pausable {
    bytes32 public constant SUBMITTER_ROLE = keccak256("SUBMITTER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    struct Batch {
        bytes32 root;
        uint64 anchoredAt;
        uint32 leafCount;
        uint16 schema;
    }

    mapping(bytes32 batchId => Batch) private _batches;

    event BatchAnchored(
        bytes32 indexed batchId,
        bytes32 indexed root,
        uint32 leafCount,
        uint16 schema,
        uint64 anchoredAt
    );

    error BatchExists(bytes32 batchId);
    error InvalidBatch();

    /**
     * @param admin Manages roles. May be the same address as the submitter.
     * @param submitter Publishes batch roots.
     * @param adminDelay Seconds a change of admin must wait.
     */
    constructor(address admin, address submitter, uint48 adminDelay)
        AccessControlDefaultAdminRules(adminDelay, admin)
    {
        if (submitter == address(0)) revert InvalidBatch();
        _grantRole(SUBMITTER_ROLE, submitter);
        _grantRole(PAUSER_ROLE, submitter);
        _grantRole(PAUSER_ROLE, admin);
    }

    function submitBatch(bytes32 batchId, bytes32 root, uint32 leafCount, uint16 schema)
        external
        onlyRole(SUBMITTER_ROLE)
        whenNotPaused
    {
        if (batchId == 0 || root == 0 || leafCount == 0 || schema == 0) revert InvalidBatch();
        if (_batches[batchId].anchoredAt != 0) revert BatchExists(batchId);
        uint64 anchoredAt = uint64(block.timestamp);
        _batches[batchId] = Batch(root, anchoredAt, leafCount, schema);
        emit BatchAnchored(batchId, root, leafCount, schema, anchoredAt);
    }

    /// @notice All zeros for a batch that was never anchored.
    function getBatch(bytes32 batchId) external view returns (Batch memory) {
        return _batches[batchId];
    }

    /// @notice Whether `leaf` belongs to an anchored batch.
    function verify(bytes32 batchId, bytes32 leaf, bytes32[] calldata proof)
        external
        view
        returns (bool)
    {
        Batch storage batch = _batches[batchId];
        return batch.anchoredAt != 0 && MerkleProof.verifyCalldata(proof, batch.root, leaf);
    }

    function pause() external onlyRole(PAUSER_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }
}
