# RCA: WIDE-760 - KYC Publish Failure (`Local: Unknown topic`)

## Incident Summary
- **Incident ID**: WIDE-760
- **Service area**: KYC data publishing pipeline
- **Observed log**:
  `{"message":"Error pushing KYC data: Local: Unknown topic","level":400,"level_name":"ERROR","channel":"production","datetime":"2026-03-02T11:39:08.992605+05:30"}`
- **When observed**: 2026-03-02 11:39:08.992605 +05:30 (production)

## Executive Summary
The KYC producer attempted to publish to a Kafka topic name that the connected Kafka cluster did not recognize. In Kafka clients, `Local: Unknown topic` indicates that metadata lookup for the configured topic failed (topic missing, misspelled, wrong environment value, or not visible in cluster metadata). As a result, KYC events were not published.

## Root Cause
**Primary root cause:** Topic configuration and Kafka cluster state were out of sync for KYC publishing.

At publish time, the producer resolved a topic name that was not available in broker metadata. This is consistent with:
1. Topic not created in production, or
2. Topic name drift/typo in runtime configuration, or
3. Environment mismatch (producer pointing to a cluster where that topic does not exist).

Given the exact error signature, the failure occurred before business payload processing and at the Kafka topic resolution stage.

## Contributing Factors
1. **Missing startup guardrail**: No fail-fast validation that required Kafka topics exist at boot.
2. **Insufficient diagnostic context**: Log line does not include topic name, cluster/bootstrap servers, partitioning key, or request/correlation ID.
3. **Provisioning gap**: Topic lifecycle appears decoupled from service deployment (no guaranteed topic creation/validation in release flow).

## Customer/Business Impact
- KYC events failed to publish for affected requests during the incident window.
- Downstream consumers dependent on this topic would not receive updates, causing delayed or missing KYC state propagation.
- Manual replay/backfill may be required for failed KYC records.

## Evidence
The logged producer error:
- `Local: Unknown topic`

Kafka client semantics make this a topic metadata/configuration issue rather than a payload serialization or consumer-side processing issue.

## Corrective Actions
### Immediate
1. Verify the exact configured topic name in production for KYC publishing.
2. Validate topic existence in the target Kafka cluster.
3. If missing, create topic with required partitions/replication and correct ACLs.
4. Replay failed KYC publish attempts from retry queue/log store (if available).

### Preventive
1. **Fail-fast startup check** for all required topics (block startup if topic missing).
2. **Infrastructure-as-code topic management** (versioned topic definitions, promoted with release).
3. **Structured producer logging** including:
   - resolved topic name
   - bootstrap cluster identifier
   - event key/request ID
   - error code/category
4. **Alerting rule** on `Unknown topic` errors with low threshold (e.g., >=1 in production).
5. **Pre-release validation gate** that checks topic availability in target environment.

## Prevention Ownership (Suggested)
- **Platform/Kafka team**: topic provisioning automation and ACL validation
- **Service team**: startup validation, richer logging, replay tooling
- **SRE/Release**: deployment gate for topic existence checks

## Final Conclusion
This incident was caused by a Kafka topic metadata mismatch in production (configured KYC topic not recognized by broker metadata), not by payload content or consumer logic. The durable fix is to couple topic provisioning and validation with deployment, and to fail fast when required topics are unavailable.
