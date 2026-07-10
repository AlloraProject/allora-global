# Research artifacts

These files are the published outputs of the Allora Global research paper's retrospective
benchmark (*Allora Global: Context-Aware Inference Synthesis for Real-World Coordination*, v1.0),
copied unchanged from `whitepaper/results/empirical/`. The API serves them on the Evidence page
and checks each file's SHA-256 against `empirical-artifact-manifest.json` at load time.

| File | Contents |
| --- | --- |
| `empirical-results.json` | Metrics, bootstrap intervals, comparisons, weights, subgroups, sensitivity and rolling-origin results |
| `test-predictions.csv` | Sanitized predictions for the 360 temporal-evaluation events (no attendee identifiers) |
| `subgroup-results.csv` | Exploratory subgroup Brier point estimates |
| `empirical-artifact-manifest.json` | Hashes and provenance for the pipeline outputs |

## Attribution and license

Derived from N. Schwitter, *Offline Meetups on the German-Language Wikipedia* (2023), Open
Science Framework, doi:[10.17605/OSF.IO/EHA4R](https://doi.org/10.17605/OSF.IO/EHA4R), licensed
under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). These derived files are
shared under the same license.

The benchmark is retrospective and not preregistered. It evaluates documented turnout at realized
meetups; it does not measure failed proposals, invitation exposure, verified attendance, welfare,
safety, or causal effects of recommendation.
