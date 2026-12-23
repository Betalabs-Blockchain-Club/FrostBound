// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @notice TEST ONLY, never deployed. Rebuilds a record's leaf with Solidity's
 * own encoder, to check the TypeScript in packages/contracts/src/records.ts.
 */
contract RecordLeafHarness {
    struct Record {
        uint16 schema;
        string recordType;
        bytes32 recordId;
        bytes32 subject;
        string refText;
        bytes32 relatedRecordId;
        uint256 amount;
        uint64 occurredAt;
        bytes32 salt;
    }

    function leaf(uint256 chainId, address registry, Record calldata r)
        external
        pure
        returns (bytes32)
    {
        // Two halves only to stay within the stack; every field is one word,
        // so the bytes are those of a single abi.encode.
        bytes memory head = abi.encode(
            keccak256("FrostBound.Record"),
            chainId,
            registry,
            r.schema,
            keccak256(bytes(r.recordType)),
            r.recordId
        );
        bytes memory tail = abi.encode(
            r.subject,
            keccak256(bytes(r.refText)),
            r.relatedRecordId,
            r.amount,
            r.occurredAt,
            r.salt
        );
        return keccak256(bytes.concat(keccak256(bytes.concat(head, tail))));
    }
}
