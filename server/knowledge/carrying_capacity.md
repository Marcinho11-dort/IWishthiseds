# Carrying Capacity & Overgrazing Prevention Methodology

AgroPulse calculates sustainable herd residence time using the **Proper-Use Factor (PUF = 45%)** standard from arid/montane rangeland agronomy.

## Formula
1. **Available Usable Forage (kg DM)**:
   `Sum across active pasture paddocks of (Area_ha * Biomass_kg_per_ha * 0.45)`
   Leaving 55% residual dry matter protects perennial root crowns (Artemisia, Festuca, Carex) against wind erosion and topsoil crusting.
2. **Livestock Dry-Matter Intake**:
   - **Sheep & Goats**: `1.8 kg DM/head/day` (`0.15 AU`), `5.5 L water/day`
   - **Beef & Dairy Cattle**: `11.5 kg DM/head/day` (`1.00 AU`), `45.0 L water/day`
   - **Steppe Horses**: `13.0 kg DM/head/day` (`1.15 AU`), `40.0 L water/day`
3. **Sustainable Grazing Days**:
   `Floor(Available Usable Forage / Daily Herd Intake_kg)`. When days drop below `14` days, AgroPulse triggers an urgent rotation alert.
