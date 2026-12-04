# AgroPulse Uzbekistan — Multi-Page Platform Architecture

AgroPulse Uzbekistan is a complete multi-page decision twin for national rangeland intelligence across 12 Uzbekistan pasture zones, 42 rotational paddocks, and 24 water sources.

## Website Pages & Navigation Routes
- **Home (`/`, route `"home"`)**: Overview landing site with interactive 3D Satellite Scanner Hero, live Uzbekistan steppe summary cards, and navigation hubs.
- **3D Atlas Map (`/map`, route `"map"`)**: Full-screen MapLibre GL JS + AWS Terrarium 3D DEM + Esri Satellite interactive terrain workspace with extruded NDVI paddocks, rotational routes, water pins, 12-month scrubber, and Pastoralist/Ministry lenses.
- **3D Science Lab (`/lab`, route `"lab"`)**: Four interactive Three.js 3D experiences beyond the map: (1) `soil` — 3D Living Soil, Roots & Grass Cube reacting live to Open-Meteo moisture & grazing pressure; (2) `rotation` — 120-day Rotational vs Unmanaged Continuous Time-Lapse Diorama; (3) `satellite` — Exploded 3D Optical/NDVI/Moisture spectral stack; (4) `transhumance` — 3D seasonal altitude migration sculpture from Kyzylkum winter desert to Zaamin/Kamchik summer alpine yaylov.
- **Field View 360° & Steppe GeoGuessr (`/field`, route `"field"`)**: Eye-level first-person 3D ground explorer over real Terrarium elevation and satellite imagery with connected paddock-to-water waypoints (`Forward`, `Back`, compass headings, slope/altitude HUD), geotagged Wikimedia landscape references where available, plus an interactive Steppe GeoGuessr Challenge game.
- **Planner & Economics (`/planner`, route `"planner"`)**: Combined Livestock Carrying Capacity Simulator, Paddock A->B->C->D grazing schedule, and Pasture Economics & Feed Cost Calculator estimating USD & UZS hay-replacement savings.
- **Compare & Ministry Ranking (`/compare`, route `"compare"`)**: Side-by-side comparison of any two Uzbekistan pastures and sortable 12-region Ministry degradation ranking table.
- **Data Sources & Uploader (`/sources`, route `"sources"`)**: Complete data provenance disclosure (AWS Terrarium DEM, Open-Meteo Soil Moisture & ET0, Demo Baseline fixtures) and 1-click Hackathon CSV / GeoJSON Importer.
- **About & Methodology (`/about`, route `"about"`)**: Agronomy formulas, Groq AI + Edge TTS architecture, Groq API key setup guidance, and capabilities summary.
