Uzspace Hackathon Challenge 1: Sardoba Flood Impact Analysis - COMPLETE

Challenge: Flood Extent and Exposed Assets (Sardoba Dam Breach, 1 May 2020)
Data: Local data pack at server/storage/sardoba_pack/extracted/uzspace_ch1_sardoba_flood_pack/
Outputs: All deliverables under outputs/ in EPSG:32642

Key Metrics:
- Likely newly flooded area: 12,340.03 ha
- Potentially exposed cropland: 6,659.9 ha
- Potentially exposed drivable roads: 42.171 km
- Potentially exposed all roads: 94.55 km
- Validation: 10 correctDetect, 0 falsePos, 4 missedFlood, 14 correctNonFlood, 8 uncertain (sum 36)

Integration:
- Flood functionality embedded into existing /map page via FloodPanel
- No new tabs/routes added - uses existing layers button/HUD
- API endpoints serve all deliverables for frontend consumption
- Web assets mirrorable to app/public/flood/ for static GitHub Pages build

Method:
- 3x3 median speckle filter on pre/post VV and VH
- Directional backscatter decrease: post_VV - pre_VV <= -2.0 dB
- Water-like post-event backscatter: post_VV <= -14.0 dB
- Permanent water unconditionally excluded
- Flood patches <10 px removed
- All calculations in EPSG:32642 on 10 m grid
- Thresholds tuned on 10 dev_examples.gpkg points only

Limitations documented:
- SAR post-event is 4 days after breach (not instantaneous peak)
- Wet irrigated soil can create false positives
- OSM road geometry postdates May 2020 (exposure totals indicative)
- SAR cannot confirm damage, road closure, or human presence
- Validation uses 36 self-diagnostic points (optical reference 1 day earlier than SAR)