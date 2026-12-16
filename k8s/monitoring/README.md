# StreamFlex monitoring, SLOs, and autoscaling

This configuration uses the existing Prometheus installation in `monitoring`.
It does not install another Prometheus, Grafana, metrics-server, or a second
HPA. The existing `streamflex-deployment` HPA is extended in place: its CPU
target remains 50%, with 2 minimum and 5 maximum replicas, and it gains a
Prometheus-backed custom metric.

## Metric source and limitations

The NGINX frontend currently exposes no application request counter or
request-latency metric, and the project has no NGINX exporter. The installed
Prometheus does scrape kubelet/cAdvisor and currently exposes
`container_network_receive_bytes_total` for the stable StreamFlex pods.

`streamflex_stable_network_receive_bytes_per_second` is a recording rule over
that pod-level counter. It approximates incoming traffic; it is **not** an HTTP
request rate, response-byte rate, latency, or saturation metric. It can include
health probes and other inbound traffic. The HPA target of `1Mi` per replica
is a conservative initial value, not a load-test-calibrated threshold. Tune it
after measuring real traffic. If cAdvisor stops exposing the selected series,
the custom metric will become unavailable; the CPU metric remains configured.

The recording rule explicitly matches `streamflex-deployment-*` pods and
labels the resulting series with the stable Deployment name. Canary pod names
do not match and the canary deployment, canary service, stable service routing,
and application image are unchanged.

## Adapter compatibility

The cluster reports Kubernetes `v1.36.1`. The Prometheus Community
`prometheus-adapter` chart declares Kubernetes `1.21+` as its prerequisite.
Pin chart version `5.4.4` (adapter app version `v0.12.0`) when installing so
the adapter version is reproducible. The chart is configured only for the
Custom Metrics API; it leaves the existing `metrics.k8s.io` metrics-server
untouched. The adapter release uses Kubernetes Go libraries `v0.30.0` and
upstream does not publish an explicit `v1.36` compatibility matrix. The pinned
chart and adapter were smoke-tested against this project's `v1.36.1` cluster;
recheck the APIService and metric reads after Kubernetes upgrades.

## Frontend feature configuration prerequisite

The stable Deployment mounts the `feature-config.js` key from the
`streamflex-feature-config` ConfigMap at the frontend's `feature-config.js`
path. `index.html` loads this file before `script.js`. The committed manifest
keeps the existing behavior enabled with `movieSearch: true`.

For a fresh deployment, create the PriorityClass and ConfigMap before the
Deployment so the pod's required ConfigMap volume is available:

```powershell
kubectl apply --dry-run=server -f .\k8s\feature-configmap.yaml
kubectl apply -f .\k8s\priority-class.yaml
kubectl apply -f .\k8s\feature-configmap.yaml
kubectl apply -f .\k8s\deployment.yaml
```

The dry-run validates without persisting the ConfigMap. Applying the manifest
is a separate step; this review does not apply or change live resources.

## Install and validate (PowerShell)

From the repository root, apply the rule and install the adapter before
applying the combined HPA:

```powershell
kubectl apply -f .\k8s\monitoring\streamflex-network-metric.yaml
helm upgrade --install prometheus-adapter oci://ghcr.io/prometheus-community/charts/prometheus-adapter --version 5.4.4 --namespace monitoring --values .\k8s\monitoring\prometheus-adapter-values.yaml
kubectl apply --dry-run=server -f .\k8s\hpa.yaml
kubectl apply -f .\k8s\hpa.yaml
```

Allow Prometheus and the adapter to discover the rule, then verify the API,
metric value, and HPA status:

```powershell
kubectl get prometheusrule streamflex-network-metric -n monitoring
kubectl get apiservice v1beta1.custom.metrics.k8s.io
kubectl get --raw /apis/custom.metrics.k8s.io/v1beta1
kubectl get --raw "/apis/custom.metrics.k8s.io/v1beta1/namespaces/default/deployments.apps/streamflex-deployment/streamflex_stable_network_receive_bytes_per_second"
kubectl describe hpa streamflex-deployment -n default
kubectl get hpa streamflex-deployment -n default -o yaml
kubectl get deployment streamflex-deployment streamflex-canary -n default
```

Keep the existing CPU HPA and custom metric in this single HPA resource.
Creating a second HPA for the same Deployment would cause two controllers to
write the same scale subresource.

## Single-node testing limits

The API and metric can be checked on the current single-node Docker Desktop
cluster. A realistic scale-out/load-capacity test cannot establish production
capacity or multi-node availability there. Do not treat a successful API query
or an idle HPA reading as evidence that the `1Mi` threshold is calibrated.

## Initial SLOs

These are initial objectives for the stable StreamFlex service, evaluated over
a rolling 24-hour window. The installed Prometheus retains 3 days of data, so
this window is queryable; it is not enough history for a conventional
30-day objective.

### Availability: 99%

The initial availability SLI is the percentage of one-minute samples in which
the stable Deployment has at least one available replica:

```promql
avg_over_time(
  (
    max by (namespace, deployment) (
      kube_deployment_status_replicas_available{
        namespace="default",
        deployment="streamflex-deployment"
      }
    ) >= bool 1
  )[24h:1m]
) * 100
```

The target is at least 99%, allowing at most 14 minutes 24 seconds of
unavailable one-minute samples per 24 hours. This is a Kubernetes readiness
proxy, not a user-facing HTTP probe: a Ready pod can still fail through the
Service or Ingress. Gaps in kube-state-metrics are not counted as downtime and
can overstate availability; if samples disappear entirely, the SLI is absent.
Verify monitoring data-source health separately.
The retention window is 3 days, but the currently running Prometheus has not
yet collected a full 24 hours for this SLI; treat it as provisional until a
complete window is available.

### HTTP response success: 95%

The intended SLI is the percentage of user-facing HTTP requests that receive
a 2xx or 3xx response over the same rolling 24-hour window. All other response
codes count as unsuccessful; health probes and metrics scrapes are excluded.
The target is at least 95%.

This SLI is **not currently measurable**: the frontend has no request counter
or access-log exporter, and Prometheus has no StreamFlex request series. Do not
interpret pod readiness or network bytes as HTTP success. Add and scrape
request instrumentation that records total requests and response status codes
before reporting this SLO as measured. Avoid user IDs and unbounded URL paths
as metric labels.

## Prometheus alerts

`streamflex-slo-alerts.yaml` defines these Prometheus alerts using metrics
confirmed in the current installation:

| Alert | Severity | Meaning |
| --- | --- | --- |
| `StreamFlexStableDeploymentUnavailable` | critical | No stable replicas available for 2 minutes. |
| `StreamFlexDesiredReplicasUnavailable` | warning | Available stable replicas remain below desired for 10 minutes. |
| `StreamFlexHighCpuUtilization` | warning | A stable pod exceeds 80% of its CPU request for 10 minutes. |
| `StreamFlexPodRestartIncrease` | warning | A stable or canary container restart increase persists in the 15-minute window. |
| `StreamFlexPodNotReady` | warning | A stable or canary pod reports Ready=False for 5 minutes. |

The CPU alert compares cAdvisor CPU usage with kube-state-metrics CPU requests.
Restart and readiness alerts include both stable and canary pod names; they do
not modify either deployment. These alerts describe Kubernetes symptoms and
do not replace the HTTP response SLO.

Prometheus selects rules with label `release: monitoring` and has an empty
namespace selector. The new PrometheusRule is in `monitoring` with that label,
so it is selected without changing the existing Prometheus or Grafana
installations. Grafana's existing default Prometheus datasource remains
available for Explore and alert-state queries.

## Verify the SLO and alert rules

Validate the new rule without applying it, then apply it to the existing
Prometheus Operator:

```powershell
kubectl apply --dry-run=server -f .\k8s\monitoring\streamflex-slo-alerts.yaml
kubectl apply -f .\k8s\monitoring\streamflex-slo-alerts.yaml
kubectl get prometheus monitoring-kube-prometheus-prometheus -n monitoring -o jsonpath='{.spec.ruleSelector.matchLabels}'
kubectl get prometheusrule streamflex-slo-alerts -n monitoring --show-labels
```

The operator's `prometheus-operator-validated: "true"` annotation confirms
the PrometheusRule was accepted. To verify Prometheus loaded the alerts and
their current states, port-forward Prometheus and query its rules API:

```powershell
kubectl port-forward -n monitoring service/monitoring-kube-prometheus-prometheus 19090:9090
```

In another PowerShell window:

```powershell
$rules = Invoke-RestMethod 'http://127.0.0.1:19090/api/v1/rules?type=alert'
$rules.data.groups | Where-Object { $_.name -eq 'streamflex.reliability' } | Select-Object -ExpandProperty rules | Select-Object name, health, state
```

Grafana Explore can query `ALERTS{alertname=~"StreamFlex.*"}` for pending or
firing states. Healthy current conditions should leave these alerts inactive.
Do not induce outages to test them; validate their expressions against the
live metrics and use a non-production test environment for firing-path tests.

## Cluster autoscaling

The current environment is Docker Desktop Kubernetes with one node,
`desktop-control-plane`, whose provider ID is `kind://docker/desktop/desktop-control-plane`.
No Cluster Autoscaler or other node-autoscaler workload was found. Docker
Desktop manages this single-node cluster and does not provide a cloud node
group for a cloud autoscaler to expand. Node autoscaling is therefore **not
implemented or demonstrated** here. No cloud provider is identified in the
project configuration, so this repository does not include a provider-specific
cloud deployment example. Do not install a cloud autoscaler into the local
cluster.

This limitation is separate from the existing Pod HPA: its CPU and custom
metric configuration remains unchanged. HPA scale-out can add pods only while
the single node has capacity; it cannot add nodes or establish multi-node
availability.

## Stable and canary smoke, load, and soak tests

`tests/load/streamflex-load.ps1` sends HTTP GET requests separately to the
stable or canary Service. It records request count, 2xx/3xx success rate,
non-success status codes and transport errors, and per-request response time.
The response-time sample includes reading the response body. Timings are
client-side measurements and are not Prometheus latency instrumentation.

The defaults are intentionally bounded: one virtual user, five smoke requests,
30 seconds for load, and 120 seconds for soak. Virtual users are limited to
one or two; load and soak send at most one request per second per user and
durations are capped at 300 seconds. Run one target at a time. These checks
are low-intensity diagnostics, not capacity tests, and do not support a 20x
load or production-capacity claim.

The stable NodePort (`30080`) was not reachable at `127.0.0.1` from this
PowerShell environment. Use a temporary local port-forward for both targets;
this does not alter Service routing:

```powershell
# Stable Service (default test URI is http://127.0.0.1:18080/)
kubectl port-forward -n default service/streamflex-service 18080:80
```

In another PowerShell window, run:

```powershell
# Smoke: 5 requests, one user
powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\load\streamflex-load.ps1 -Mode smoke -Target stable -VirtualUsers 1 -RequestCount 5

# Low-intensity load: 30 seconds, up to 2 requests per second
powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\load\streamflex-load.ps1 -Mode load -Target stable -VirtualUsers 2 -DurationSeconds 30

# Short soak: 120 seconds, one request per second
powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\load\streamflex-load.ps1 -Mode soak -Target stable -VirtualUsers 1 -DurationSeconds 120
```

Stop the port-forward with Ctrl+C, then test the canary separately:

```powershell
kubectl port-forward -n default service/streamflex-canary-service 18081:80
```

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\load\streamflex-load.ps1 -Mode smoke -Target canary -VirtualUsers 1 -RequestCount 5
powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\load\streamflex-load.ps1 -Mode load -Target canary -VirtualUsers 2 -DurationSeconds 30
powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\load\streamflex-load.ps1 -Mode soak -Target canary -VirtualUsers 1 -DurationSeconds 120
```

The script writes timestamped JSON reports to `tests/load/results/`; keep
reports as evidence and review their `errors` and `samples` arrays as well as
the summary. A nonzero process exit indicates at least one failed request.
Previously verified smoke reports retained as evidence:

- `tests/load/results/streamflex-stable-smoke-20261214-220454-996.json`:
  five HTTP 200 responses over the stable Service port-forward.
- `tests/load/results/streamflex-canary-smoke-20261214-220510-319.json`:
  five HTTP 200 responses over the canary Service port-forward.
- `tests/load/results/streamflex-stable-smoke-20261214-220419-230.json`:
  the initial direct NodePort attempt, which recorded five connection
  refusals. This is retained as a failed check, not a successful result.

### Execution record (2026-12-14, local time UTC+05:30)

The bounded load and soak tests were run sequentially; canary testing began
only after both stable runs completed successfully. All four reports recorded
zero request errors and a 100% success rate:

| Target / mode | Run time (UTC+05:30) | Users / configured duration | Requests | Avg / median / p95 / max (ms) | Evidence |
| --- | --- | --- | ---: | --- | --- |
| Stable load | 22:08:07–22:08:41 | 2 / 30s | 60/60 | 10.94 / 7.06 / 10.07 / 118.73 | `tests/load/results/streamflex-stable-load-20261214-220841-067.json` |
| Stable soak | 22:08:44–22:10:46 | 1 / 120s | 118/118 | 7.82 / 7.48 / 9.57 / 63.46 | `tests/load/results/streamflex-stable-soak-20261214-221046-565.json` |
| Canary load | 22:10:55–22:11:27 | 2 / 30s | 60/60 | 9.22 / 7.32 / 12.48 / 72.11 | `tests/load/results/streamflex-canary-load-20261214-221127-714.json` |
| Canary soak | 22:11:30–22:13:32 | 1 / 120s | 118/118 | 7.84 / 7.38 / 9.82 / 71.15 | `tests/load/results/streamflex-canary-soak-20261214-221332-322.json` |

The request loop's one-second pacing plus response time means the soak runs
recorded 118 requests rather than exactly 120. The request counts are the
observed totals, not a configured count.

HPA and pod status were checked immediately before the first load run and
again at **2026-12-14 22:14:24 UTC+05:30** after all tests. Before testing,
the stable HPA had 2 replicas (min 2 / max 5), CPU `0%/50%`, and custom metric
`74742m/1Mi`; both stable pods were Ready with zero restarts and the canary
pod was Ready with zero restarts. After testing, HPA remained at 2 replicas
(CPU `1%/50%`, custom metric `75207m/1Mi`); stable remained 2/2 Ready and
canary 1/1 Ready, all with zero restarts. No replica counts, HPA thresholds,
deployments, or routing were changed. These are point-in-time observations,
not evidence of long-term capacity or SLO attainment.

Observe the cluster while a test is running, in another terminal:

```powershell
kubectl get hpa -n default -w
kubectl get pods -n default -o wide -w
kubectl top pods -n default
```

To inspect the existing Prometheus custom metric, port-forward the existing
Prometheus Service and query its API; this does not add another monitoring
instance:

```powershell
kubectl port-forward -n monitoring service/monitoring-kube-prometheus-prometheus 19090:9090
```

In another window:

```powershell
Invoke-RestMethod 'http://127.0.0.1:19090/api/v1/query?query=streamflex_stable_network_receive_bytes_per_second'
Invoke-RestMethod 'http://127.0.0.1:19090/api/v1/query?query=ALERTS%7Balertname%3D~%22StreamFlex.%2A%22%7D'
```

Use the existing Grafana Service and datasource for visual inspection; find
the installed Service name and port rather than installing or changing
Grafana:

```powershell
kubectl get services -n monitoring
```

Then port-forward the existing `monitoring-grafana` Service and open
`http://127.0.0.1:13000`:

```powershell
kubectl port-forward -n monitoring service/monitoring-grafana 13000:80
```

## Safe resilience plan and evidence status

No cluster failure injection or Kubernetes resource changes were performed
for this work. Do not delete pods, scale deployments manually, stop the node,
change network policy, or disrupt Prometheus/Grafana/Alertmanager for a test.
The existing stable and canary deployments and their routing are not disposable
test resources.

The two requested non-disruptive checks were run once each. They do not
simulate a Kubernetes or cluster failure:

1. **Nonexistent application path**, one GET to the canary port-forward at
   22:13:40 UTC+05:30: observed HTTP 404 in 69.98ms. The harness correctly
   counted it as unsuccessful; this confirms only the application's response
   to an invalid path. Evidence:
   `tests/load/results/streamflex-canary-smoke-20261214-221342-282.json`.
2. **Unreachable local test port**, one GET to `http://127.0.0.1:1/` at
   22:13:45 UTC+05:30: connection actively refused in 2134.1ms, with no HTTP
   status. This tests local harness error reporting, not Kubernetes
   resilience. Evidence:
   `tests/load/results/streamflex-stable-smoke-20261214-221348-827.json`.

Pod/container failure recovery, readiness-probe failure, node loss,
network-partition behavior, monitoring-stack failure, and multi-node
failover remain **untested**. Test such cases only in an explicitly isolated
namespace with disposable resources and a separately approved plan. No
temporary Kubernetes resource was created here. Ctrl+C stops a port-forward;
the generated JSON reports are retained as evidence.

### Member 2 status

| Area | State | Evidence / limitation |
| --- | --- | --- |
| Node autoscaling | Assessed; unavailable locally | One Docker Desktop node, Docker provider ID, and no autoscaler observed. No cloud provider is identified. |
| Test harness | Implemented | Configurable smoke/load/soak modes, bounded concurrency and duration, separate stable/canary targets, JSON request/latency/error reports. |
| Stable/canary smoke | Validated | Five requests per target succeeded over separate Service port-forwards; reports are in `tests/load/results/`. |
| Stable/canary load and soak | Executed | 30-second, 2-user load and 120-second, 1-user soak succeeded on both targets; see execution table. |
| Non-disruptive resilience checks | Executed | One application 404 and one local connection refusal; neither is a cluster failure test. |
| Production capacity / 20x load | Not validated | Single-node cluster and no sustained or production-scale test. |

## Remaining Member 2 work and integration plan

Status in this section is current as of 2026-12-14. It separates evidence
already collected from work that requires a cloud provider, isolated
environment, or team approval.

| Area | Status | Evidence / next step |
| --- | --- | --- |
| PriorityClasses, feature fallback, CPU/custom HPA, Prometheus alerts, and bounded load/soak | Completed and verified | Existing manifests, browser checks, live API/rule checks, server-side dry-runs, and the JSON reports above. |
| Feature ConfigMap manifest | Implemented; server-side dry-run passed, not applied | The manifest is separate from resources already deployed and live-verified; this review did not apply it. |
| Cloud node autoscaling | Blocked: cloud environment/provider not identified | Only Docker Desktop's single Docker-managed node is available. Use the provider-neutral plan below after the team selects a cloud provider and test cluster. |
| Full chaos testing | Planned, not tested | Only the one-request HTTP 404 and local connection-refusal checks were run. They do not test pod, node, or network resilience. |
| 20x load testing | Pending, not run | Existing harness is capped at two users and 300 seconds. A separate isolated target, baseline, capacity budget, and approval are required. |
| HTTP success/latency SLO alerts | Blocked on instrumentation | Prometheus currently has Kubernetes/cAdvisor metrics, but no StreamFlex HTTP request counter or latency histogram. Do not report the HTTP SLO as measured. |

### Cloud node autoscaler plan (not deployed)

The current context is `docker-desktop`; the cluster has one node,
`desktop-control-plane`, with provider ID
`kind://docker/desktop/desktop-control-plane`. No cloud provider or managed
node pool is identified in the project or cluster. Docker Desktop owns the
local node lifecycle and does not expose a cloud autoscaling group/node pool
for Cluster Autoscaler to resize. The Kubernetes HPA scales pods, not nodes.
No cloud autoscaler is installed or claimed to be working.

After the team chooses a provider and supplies an approved non-production
cluster, implementation should be provider-specific and reviewed before
deployment:

1. Select a dedicated managed node pool/node group with team-approved
   minimum, desired, and maximum size, instance shape, zones, labels, taints,
   quotas, and budget limits. Keep it separate from production pools.
2. Provide least-privilege cloud identity for the autoscaler to discover and
   adjust only that pool. Configure the provider's required tags/resource
   groups and workload identity or service-account binding; do not embed
   credentials in manifests.
3. Pin a Cluster Autoscaler version compatible with the selected Kubernetes
   version and provider. Review discovery flags, scale-down behavior,
   disruption budgets, node-group boundaries, and resource requests before
   rollout.
4. Validate first in staging: inspect controller logs/events and node-pool
   state, schedule an approved disposable workload that cannot fit, verify a
   node is added and the workload becomes schedulable, then test scale-down
   only within approved pool limits. Record actual cloud events and costs.
5. Define rollback to the prior autoscaler configuration and a human-operated
   node-pool size before the test. Do not run these steps in Docker Desktop or
   against production without owner approval.

No provider-specific manifest is included because the provider is unknown.
Permissions, pool sizing, costs, and scale-up/scale-down behavior remain
unverified.

### Non-destructive resilience plan

Current configuration reviewed: stable has two replicas and HTTP `/`
readiness/liveness probes; canary has one replica but no explicit readiness or
liveness probes. Stable HPA bounds are 2–5 replicas with CPU target 50% and
the configured network-bytes custom metric. The existing PDB has
`minAvailable: 1` and selector `app: streamflex`, which matches both stable
and canary pods; it is not a stable-only availability guarantee.

| Scenario | Objective / expected result | Actual result | Status |
| --- | --- | --- | --- |
| One GET to a nonexistent app path | Record the returned HTTP code; no workload disruption | Canary returned 404; recorded in `tests/load/results/streamflex-canary-smoke-20261214-221342-282.json` | Executed; app-level check only |
| One request to an unused loopback port | Test client error reporting; expect connection refusal | Connection refused; recorded in `tests/load/results/streamflex-stable-smoke-20261214-221348-827.json` | Executed; local harness only |
| Readiness/liveness recovery | In a disposable namespace, verify a test workload becomes unready and recovers after the test fault is removed | Not run | Pending; requires isolated test resources and approval |
| Pod eviction/restart and PDB behavior | In an isolated test namespace, verify availability and disruption-budget behavior without touching existing StreamFlex pods | Not run | Pending; do not use the current stable/canary workloads |
| Node loss or network partition | Verify recovery across nodes and network boundaries | Not run | Blocked by the single-node local environment; requires approved multi-node staging |
| Monitoring-stack failure | Verify alert/data-source behavior during a controlled monitoring fault | Not run | Pending; do not disrupt the shared monitoring namespace |

Before any fault-injection test, create a separately approved test namespace
with disposable workloads, explicit quotas/limits, and isolated Services.
Capture baseline and after-state pod readiness/restarts, HPA status, and
Prometheus alert state. Stop on unexpected effects outside that namespace.
No Kubernetes failure injection has been performed; no existing deployment,
node, network, or monitoring component should be disrupted for this plan.

### 20x load-test plan (pending approval and isolated capacity)

The completed low-intensity 30-second runs used two users and recorded 60
requests each (nominally about 2 requests/second during the configured test
window). This is one small sample, not a statistically established capacity
baseline. The 120-second one-user soaks recorded 118 requests each. The
current harness intentionally caps users at two and duration at 300 seconds;
do not raise these limits or point a higher-volume tool at the existing stable
or canary endpoints.

Proposed procedure, only after an isolated test environment and owner approval:

1. Use a disposable deployment with the same image/configuration and a
   separate Service; verify resource requests/limits, quotas, HPA bounds,
   node capacity, and monitoring before testing. Do not use a public or
   production endpoint.
2. Establish a repeatable baseline with at least three runs and calculate
   actual throughput, error rate, p95 latency, and resource use. Define 20x
   as twenty times that measured baseline, not as a guessed user count.
3. Use a separately reviewed load generator capable of a controlled arrival
   rate; advance through 1x, 2x, 5x, 10x, then 20x only when each stage meets
   pre-agreed error, latency, resource, and pod-readiness gates.
4. Stop immediately on unexpected 5xx/errors, sustained latency regression,
   memory/CPU pressure, restarts/readiness failures, unschedulable replicas,
   or HPA/node-pool limits. Save raw run output and Prometheus/HPA evidence.
5. Do not change HPA limits or node-pool bounds to force a pass. Review
   observed limits and rollback/cleanup with the environment owner.

No 20x run has been executed. The baseline above is illustrative only and
must be re-established in the isolated environment before setting a target.

### HTTP SLO instrumentation plan (not implemented)

The application is a static site served by the stock `nginx:alpine` image.
The repository has no NGINX exporter/configuration, HTTP request counter,
status-code series, or latency histogram; Prometheus scrape configuration
currently provides Kubernetes/cAdvisor metrics instead. Browser-side counts
would not be an aggregate server-side SLI. The existing 95% HTTP-success SLO
therefore remains defined but **unmeasured**.

A read-only query of the current Prometheus metric-name index on 2026-12-14
found no StreamFlex, NGINX, or Ingress HTTP request/latency series. Generic
Prometheus, Grafana, and Kubernetes API-server HTTP metrics are telemetry for
those components, not StreamFlex application measurements. The only
`streamflex_` series found was the network-receive recording metric described
above.

Candidate implementation, subject to application-owner review, is to expose
bounded-cardinality NGINX access-log metrics through a reviewed exporter (or
equivalent server-side instrumentation), including:

- `streamflex_http_requests_total` with normalized route, method, and status
  class/code labels.
- Histogram family `streamflex_http_request_duration_seconds`, whose bucket
  series are named `streamflex_http_request_duration_seconds_bucket` and
  carry normalized route, method, and `le` labels.

Never label metrics with raw URLs, query strings, user identifiers, or other
unbounded values. Add the exporter/configuration and scrape target without
replacing the existing Prometheus/Grafana stack; set resource requests/limits
and a bounded scrape path. This requires changes to the NGINX image/workload
and a staged rollout, so it was not attempted as part of this documentation
work.

After metrics are available, validate request totals and status codes with
test traffic, confirm histogram buckets and Prometheus target health, then
review candidate alerts with the team. A proposed error-rate alert is based
on the five-minute ratio of non-2xx/3xx requests to all requests exceeding
5%; a proposed p95-latency alert should use a threshold agreed after baseline
measurement. Neither alert is configured or verified today. Continue to
report the 95% HTTP SLO as not measurable until the series are scraped and
validated.

### Evidence and final integration checklist

- [x] Kubernetes server-side dry-runs for the listed manifests; Helm rendering
  for the pinned Prometheus Adapter chart.
- [x] Existing Custom Metrics API/HPA metric and Prometheus alert loading
  verified in the local cluster; see the commands and observations above.
- [x] Stable/canary load and soak JSON reports and the two non-disruptive
  single-request checks recorded above.
- [ ] Screenshots of HPA metric status, Prometheus alert rule states, and
  Grafana queries. No screenshot evidence is currently committed; capture it
  from the approved staging environment without exposing credentials.
- [ ] Provider selection, cloud credentials/permissions review, and isolated
  node-pool validation.
- [ ] Isolated chaos/resilience test approval and execution.
- [ ] HTTP request/latency instrumentation, scrape validation, and approved
  HTTP alert thresholds.
- [ ] Staged 20x run only after baseline, capacity review, and explicit
  approval.

Final integration should first resolve the provider and test-environment
owners, then approve instrumentation and isolated test plans. Review and
attach the resulting evidence before claiming cloud autoscaling, chaos
coverage, 20x capacity, or measured HTTP SLOs.
