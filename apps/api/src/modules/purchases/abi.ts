import { parseAbi } from "viem";

export const PAYMENT_ROUTER_ABI = parseAbi([
  "function treasuryRecipient() view returns (address)",
  "function payForQuote(bytes32 purchaseReference) payable",
  "event PurchasePaymentReceived(bytes32 indexed purchaseReference, address indexed payer, address indexed recipient, uint256 amountWei)",
]);
