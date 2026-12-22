// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControlDefaultAdminRules} from
    "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

/**
 * @title FrostBoundPurchaseReceipt
 * @notice One public event for each Snowflake purchase, and one for a refund
 * of it. No POL, tokens or personal data: the references are opaque hashes
 * made off chain. An event says what the FrostBound server recorded, not that
 * it is true.
 *
 * One wallet may hold every role. The roles stay separate on chain, so the
 * submitter can later be moved to another address without a new contract.
 * The contract holds no POL and has no way to send any.
 */
contract FrostBoundPurchaseReceipt is AccessControlDefaultAdminRules, Pausable {
    bytes32 public constant SUBMITTER_ROLE = keccak256("SUBMITTER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");
    /// @notice Most purchases one transaction may record.
    uint256 public constant MAX_BATCH = 10;

    struct PurchaseInput {
        bytes32 purchaseId;
        bytes32 playerReference;
        bytes32 itemReference;
        uint256 snowflakesSpent;
        uint64 purchasedAt;
        uint16 schemaVersion;
    }

    /// @notice The block a purchase or refund ID was recorded in; 0 if never.
    mapping(bytes32 id => uint256) public recordedAt;
    /// @notice A purchase's refund ID; 0 if it was not refunded.
    mapping(bytes32 purchaseId => bytes32) public refundOf;

    event PurchaseRecorded(
        bytes32 indexed purchaseId,
        bytes32 indexed playerReference,
        bytes32 indexed itemReference,
        uint256 snowflakesSpent,
        uint64 purchasedAt,
        uint16 schemaVersion
    );
    event PurchaseRefunded(
        bytes32 indexed refundId,
        bytes32 indexed purchaseId,
        bytes32 indexed playerReference,
        uint256 snowflakesRefunded,
        uint64 refundedAt,
        uint16 schemaVersion
    );

    error AlreadyRecorded(bytes32 id);
    error AlreadyRefunded(bytes32 purchaseId);
    error UnknownPurchase(bytes32 purchaseId);
    error InvalidReceipt();
    /// @dev A batch is empty or holds more than MAX_BATCH purchases.
    error InvalidBatch();

    /**
     * @param admin Manages roles. May be the same address as the submitter.
     * @param submitter Publishes receipts.
     * @param adminDelay Seconds a change of admin must wait.
     */
    constructor(address admin, address submitter, uint48 adminDelay)
        AccessControlDefaultAdminRules(adminDelay, admin)
    {
        if (submitter == address(0)) revert InvalidReceipt();
        _grantRole(SUBMITTER_ROLE, submitter);
        _grantRole(PAUSER_ROLE, admin);
    }

    /// @notice Up to MAX_BATCH purchases in one transaction, one event each.
    /// All or none: one bad or repeated purchase ID reverts the whole batch.
    function recordPurchases(PurchaseInput[] calldata purchases)
        external
        onlyRole(SUBMITTER_ROLE)
        whenNotPaused
    {
        uint256 count = purchases.length;
        if (count == 0 || count > MAX_BATCH) revert InvalidBatch();
        for (uint256 i = 0; i < count; i++) {
            PurchaseInput calldata p = purchases[i];
            _recordPurchase(
                p.purchaseId,
                p.playerReference,
                p.itemReference,
                p.snowflakesSpent,
                p.purchasedAt,
                p.schemaVersion
            );
        }
    }

    function recordPurchase(
        bytes32 purchaseId,
        bytes32 playerReference,
        bytes32 itemReference,
        uint256 snowflakesSpent,
        uint64 purchasedAt,
        uint16 schemaVersion
    ) external onlyRole(SUBMITTER_ROLE) whenNotPaused {
        _recordPurchase(
            purchaseId, playerReference, itemReference, snowflakesSpent, purchasedAt, schemaVersion
        );
    }

    /// @notice A purchase can be refunded once, and only after it is recorded.
    function recordRefund(
        bytes32 refundId,
        bytes32 purchaseId,
        bytes32 playerReference,
        uint256 snowflakesRefunded,
        uint64 refundedAt,
        uint16 schemaVersion
    ) external onlyRole(SUBMITTER_ROLE) whenNotPaused {
        _check(playerReference, snowflakesRefunded, refundedAt, schemaVersion);
        // A refund's own ID is not a purchase that can be refunded.
        if (recordedAt[purchaseId] == 0 || purchaseId == refundId) {
            revert UnknownPurchase(purchaseId);
        }
        if (refundOf[purchaseId] != 0) revert AlreadyRefunded(purchaseId);
        _record(refundId);
        refundOf[purchaseId] = refundId;
        emit PurchaseRefunded(
            refundId, purchaseId, playerReference, snowflakesRefunded, refundedAt, schemaVersion
        );
    }

    function pause() external onlyRole(PAUSER_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    function _recordPurchase(
        bytes32 purchaseId,
        bytes32 playerReference,
        bytes32 itemReference,
        uint256 snowflakesSpent,
        uint64 purchasedAt,
        uint16 schemaVersion
    ) private {
        _check(playerReference, snowflakesSpent, purchasedAt, schemaVersion);
        if (itemReference == 0) revert InvalidReceipt();
        _record(purchaseId);
        emit PurchaseRecorded(
            purchaseId, playerReference, itemReference, snowflakesSpent, purchasedAt, schemaVersion
        );
    }

    function _check(bytes32 playerReference, uint256 amount, uint64 at, uint16 schemaVersion)
        private
        pure
    {
        if (playerReference == 0 || amount == 0 || at == 0 || schemaVersion == 0) {
            revert InvalidReceipt();
        }
    }

    function _record(bytes32 id) private {
        if (id == 0) revert InvalidReceipt();
        if (recordedAt[id] != 0) revert AlreadyRecorded(id);
        recordedAt[id] = block.number;
    }
}
