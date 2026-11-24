// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title FrostBoundPaymentRouter
 * @notice Minimal forwarding contract binding an opaque server-issued purchaseReference
 *         to a Polygon Amoy POL payment without storing any PII on-chain.
 */
contract FrostBoundPaymentRouter {
    address payable public immutable treasuryRecipient;

    event PurchasePaymentReceived(
        bytes32 indexed purchaseReference,
        address indexed payer,
        address indexed recipient,
        uint256 amountWei
    );

    error ZeroAddress();
    error ZeroAmount();
    error ZeroReference();
    error ForwardFailed();

    constructor(address payable _treasuryRecipient) {
        if (_treasuryRecipient == address(0)) revert ZeroAddress();
        treasuryRecipient = _treasuryRecipient;
    }

    function payForQuote(bytes32 purchaseReference) external payable {
        if (purchaseReference == bytes32(0)) revert ZeroReference();
        if (msg.value == 0) revert ZeroAmount();

        (bool sent, ) = treasuryRecipient.call{value: msg.value}("");
        if (!sent) revert ForwardFailed();

        emit PurchasePaymentReceived(
            purchaseReference,
            msg.sender,
            treasuryRecipient,
            msg.value
        );
    }
}
