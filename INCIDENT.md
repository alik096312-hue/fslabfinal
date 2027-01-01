# West replica exercise

The proxy stayed reachable when west stopped. ReplicaLost fired. All 100 unique opens in each run matched a single journal entry per show. No acknowledgement was missing. There were 20 deliberate stale opens per run and no unexpected failures or timeouts.

|20 clients, seed 241889|Healthy|Interrupted|
|-|-:|-:|
|Operations per second including stop barrier|440.30|113.16|
|Live read p50 / p95 in ms|32.80 / 70.15|91.15 / 252.27|
|Successful p50 / p95 in ms|35.41 / 96.97|96.60 / 301.50|
|East / west responses|500 / 500|950 / 50|
|Accepted keys / unexpected errors|100 / 0|100 / 0|

Evidence in healthy.json and loss.json under evidence includes 100 pre-run GETs per scenario, 880 live reads, 100 independent openings and 20 conflicts. Identical client schedules use separate prefixes for fresh namespaces. The test clock spans send through response body completion. Percentiles select ceiling of p times count in sorted successful durations, excluding conflicts. The healthy targets of under 500 ms and under 1% failures passed. Hardware exposed four CPUs on AMD EPYC 7763, 16 GiB cgroup limit, Linux 6.18.64. The workload targets 100 shows containing at most one event each. Separate SQL testing used 100,001 events.

After operation 100 the generator waited for west to stop. Stop completed at 04:22:31.548 UTC on the lab clock. The first confirmed recovered response came from west at 04:22:55.659, a 24.111 s observed interval including the alert hold and health checks. This is a detection interval, not exact downtime. East served the remaining 900 requests. The throughput interval excludes the post-workload hold and recovery probes. Other lab activities overlapped, including service setup and tests. The change cannot be attributed to replica count alone.

At 04:22:32.877 UTC the client started open-96. East returned 201 after 223.5 ms. The server reported 180.1 ms and PostgreSQL recorded v1 at 04:22:33.050. Match request a80e6008-786d-421d-be93-9b34ef3c0f60 across telemetry.json and loss.json. dashboard.png shows the scrape gap. Database wait time would need separate tracing. The response was to keep east serving, restart west, observe health, then require a west response and reconcile the journals.

The cache exercise in exercise.json measured one cold read at 412 ms and the next hit at 39 ms. The first post-commit read missed at v1. The fallback reads were about 22 and 10 ms with Redis stopped. These are individual observations including connection startup. Redis saves rendered-view computation and historical lookup on hits, while every authenticated read still checks revocation and the authoritative head. PostgreSQL failure returned 503. Following recovery the publication remained readable at v2 and v19.
