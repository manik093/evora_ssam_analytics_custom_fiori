# SSAM Analytics – Technician Utilization (FPM custom page)

## Run in SAP Business Application Studio
1. Upload the project folder into your BAS dev space (drag the folder into the Explorer, or push it to your Git repo and clone it).
2. Open `ui5.yaml` and set `backend.url` and `backend.destination` (the destination that points to your S/4 system). Set `client` if needed. Do the same in `ui5-local.yaml`.
3. Open a terminal in the project folder:
   ```
   npm install
   npm start
   ```
   The app opens in a preview launchpad (`test/flp.html#app-preview`).
   - `npm run start-noflp` opens it without the launchpad.
   - `npm run start-local` uses a locally installed SAPUI5 version (see `ui5-local.yaml`).

## Where things are
| Path | What it is |
|---|---|
| `webapp/manifest.json` | App descriptor. `sap.ui5/config/technicianUtilization` holds the 85 % target, engagement band limits and the stale-sync threshold. |
| `webapp/Component.js` | Fiori elements AppComponent. |
| `webapp/ext/main/view/Main.view.xml` | Page layout: tabs, filter bar, KPI tiles, charts, funnel, table. |
| `webapp/ext/main/controller/Main.controller.js` | Data loading ($apply queries on the `analytics` model) and all calculations. |
| `webapp/css/style.css` | Tile and card styling. |
| `webapp/localService/mainService/metadata.xml` | Copy of the service metadata (used by tooling). |

## Service
`/sap/opu/odata4/sap/zsat_ui_utilization_o4_b/srvd/sap/zsat_ui_utilization_o4/0001/`
