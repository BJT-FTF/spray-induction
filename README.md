# Spray Induction

Offline site inductions for Future Drone tech. The app replaces the paper Chemical Operations Induction Record with a tap-through checklist, handwritten signatures, and a shareable A4 PDF.

## For operators

1. Open the app in Safari on your iPhone or iPad while online.
2. Tap **Share**, then **Add to Home Screen**. Open **Spray Induction** from its icon while online and wait for **Offline ready**.
3. Tap the company name in the header to change it for this device and future PDFs. Tap **Start new induction** to fill in the job, brief everyone, record the ticks, and collect signatures.
4. Tap **Finish & share PDF** and save or send the PDF to your usual records destination. You can reopen it from **Completed inductions** later on the same device.
5. For another group at the same site, use **Next induction, same job**. Check the prefilled details before starting the new briefing.

Completed inductions, drafts, signatures, and saved entries live in the browser or installed app on the device. The app does not upload them to GitHub, and they do not sync between devices. Keep a copy of each signed PDF in your normal records location. Clearing website data can erase the device copy. **Saved names → Export / Import** transfers people and chemicals between devices without transferring signed records.

## Maintain the app

- Serve the GitHub Pages project from the `main` branch, `/docs` folder.
- For local development, run `python3 -m http.server 8080 --directory docs` from this directory and open `http://localhost:8080`.
- Run the model and PDF tests with `node --test tests/*.test.mjs`.
- When shipping a new version, increment the service-worker cache version in `docs/sw.js`. Keep the shell file list current. All paths are relative to the Pages project.
- PDF generation uses the vendored jsPDF distribution. Its licence is in `docs/vendor/jspdf-LICENSE.txt`.
