BirrLLM Alpha1 — Native Offline Installables (built from BirrScript)
=====================================================================
BismiLLAH Ar-Rahman Ar-Roheem. Astaghfirullaaha wa atoobu ilayh.

Install (any platform):
1. Download the zip for your platform AND birrllm-native-store-data.zip.
2. Create one folder, e.g. "BirrLLM".
3. Unzip the platform zip into it (binary + app/ + engine/ + tools/).
4. Unzip birrllm-native-store-data.zip over the SAME folder (adds store/).
5. Run the binary:
   - Linux/macOS:  ./birrllm-native
   - Windows:      birrllm-native.exe
6. Open http://localhost:8080 — the engine runs on YOUR device, fully offline.
   (PWA installable from the browser for an app-like window.)

After step 4 the app never needs the internet again.
To rebuild the store from source: bash tools/build-store.sh
To verify integrity: sha256sum -c SHA256SUMS
