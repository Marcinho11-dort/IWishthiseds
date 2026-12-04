# Data and organizer resources

The real organizer material has not arrived. It may resemble the owner's example of a topic heading followed by authoritative links and brief descriptions. The NASA list was an example of delivery format. Urban Heat Islands is the commissioned subject.

## Source ingestion

Accept an organizer brief and a collection of URLs or files. Create a resource catalog with stable IDs, titles, URLs or file references, purpose, access status and relevant notes. Save retrieved evidence and extracted text with source/version metadata. Keep large raster or tabular data in suitable storage and query it through analytical tools.

Website retrieval, document extraction and dataset processing run server-side. Determine file types from actual inputs. Add appropriate adapters when the material calls for them, such as HTML/PDF, CSV/Excel, GeoJSON, GeoTIFF/COG, shapefiles or APIs. The initial architecture should make these additions straightforward without implementing speculative parsers for every format.

Start with working brief-text/URL-catalog ingestion and coherent JSON/GeoJSON demo fixtures. For a supplied URL, retrieve readable content when available, record failure clearly when inaccessible and preserve its role in the catalog. A background article may support explanations while supplying no measurable geographic layer.

## Suggested shared representation

Keep the implementation small and explicit. Adapt these fields as needed while preserving their meaning.

- Dataset has an ID, immutable version, title, demo/real status, bounds, available dates, source IDs, method version and capabilities.
- A source records title, canonical URL or file, publisher, access time, observation dates where known, relevant excerpt or location, units/resolution where applicable and usage requirements.
- Region has a stable ID, label, geometry, source, area and geographic reference information.
- Observation has region or grid location, metric, value or missing marker, unit, observed time, source and quality flags.
- A derived result records inputs, method, parameters, dataset version, coverage and output.
- Scenario records the base dataset version, interventions, costs, assumptions and computed outputs.

Capabilities describe actual available inputs. Examples include temperature observations, multiple comparable dates, vegetation measurements, building geometry/heights, pedestrian network, facilities, cost assumptions and a validated cooling model.

## Coherent demo fixtures

Create a small set of plausible fictional districts with spatially aligned geometries, temperatures, vegetation coverage, facilities and a small pedestrian graph. Include two explicitly synthetic dates and user-entered example intervention costs for demonstrating the agreed features.

State clearly that these are synthetic observations. Label the fixture's geographic context. If an actual basemap is used, synthetic overlays must remain clearly identifiable. Every metric, rank, chart, answer and report must derive from the same fixture.

Include a region with missing observations and a resource without numeric data so capability/failure paths can be exercised. Explain fictional values in About/Methods and exports. Keep scientific interpretation tied to the type of measurement represented.

## Analytical requirements

- Surface temperature and air temperature retain distinct names and units.
- A surface urban heat island intensity calculation needs an explicitly defined reference area and comparable observations. A temperature layer alone can show hot locations without establishing a defensible reference difference.
- Respect observation date, time of day, season and sensor/resolution when comparing.
- Decode raster units, scale/offset, cloud flags and NoData before analysis when applicable.
- Compute polygon area in a suitable coordinate system or with appropriate geodesic methods.
- Distinguish area-weighted statistics from unweighted averages of sample points or regions.
- Exclude missing data from valid-value summaries and report coverage.
- Preserve uncertainty and limits of spatial resolution. Show fine-grained claims only when the data supports them.
- Explain a ranking's criteria and weights. Show which factors are unavailable.
- Keep unit conversions and rounding consistent. Preserve full precision in calculations and round at display time.
- An intervention prediction requires a documented method. Qualitative advice, edited scenarios and measured changes must be labeled appropriately.

## Activation, consistency and retries

Stage imports and validate before activation. Failed imports preserve the previous usable dataset. Make import retries idempotent where practical using source fingerprints and explicit versions.

All analytical requests carry the dataset version and current selection. Activate a new dataset as a consistent switch. Cancel or mark stale in-flight work and refresh dependent views. Rebuild knowledge indexes and invalidate answer/audio/report caches when data or methods change.

Saved views and shared links must detect removed regions, dates or layers and explain recovery. Source documents may contain external instructions. Treat retrieved text as evidence and keep application behavior governed by the owner and action schemas.
