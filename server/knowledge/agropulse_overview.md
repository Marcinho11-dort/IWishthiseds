# AgroPulse Uzbekistan — System Overview & Data Transparency

AgroPulse Uzbekistan is a geospatial decision twin for national rangeland management, pastoral herd planning, and ministry degradation monitoring across 12 ecological pasture zones (42 rotational paddocks, 24 mapped water sources) spanning Karakalpakstan, Kyzylkum, Nuratau, Aidar-Arnasay, Zaamin, Kushrabat, Guzor, Dehqonobod, Boysun, Ohangaron, Kamchik, and Sokh.

## Real vs. Baseline Data Disclosure
- **Real 3D Terrain Elevation**: Live AWS Open Data Terrarium DEM raster-dem tiles (`256px` heightmaps) render mountain slopes and steppe relief directly in 3D.
- **Real Soil Moisture & Drought Telemetry**: Live Open-Meteo Forecast API returns 7-day past + 7-day forecast volumetric soil moisture (`0-7 cm` and `7-28 cm`, `m3/m3`), FAO reference evapotranspiration (`ET0 mm/day`), precipitation (`mm`), and maximum air temperature (`deg C`) per pasture coordinate without an API key.
- **Baseline Pasture Fixtures & Hackathon Override**: Monthly NDVI indices and forage dry-matter biomass baselines are ecologically calibrated reference curves until official GeoJSON or CSV organizer layers are uploaded via the **Import Dataset** modal.
