# Camera to critique: research, 2026-11-23

Background for the camera issue: plug in the A7C II or GR IV, then the take opens ready
to cull, match and critique. V = checked at the link. U = uncertain or inferred.

## The two cameras on a Mac

**Sony A7C II**
- **USB Connection Mode** options: USB Streaming, MassStorage (MSC), MTP, PC Remote, and
  "Sel. When Connect". The default is "Sel. When Connect", which asks on every plug-in.
  V [help guide](https://helpguide.sony.net/ilc/2360/v1/en/contents/0601_usb_connection.html),
  [defaults](https://helpguide.sony.net/ilc/2360/v1/en/contents/231h_default_value_list_setup_ilc2360.html)
- **MSC** mounts a volume with a `DCIM` folder. **MTP** shows up in Image Capture. U for MTP.
- **USB power** runs the camera, but the battery doesn't charge while it's on.
  V [link](https://helpguide.sony.net/ilc/2360/v1/en/contents/0601B_usb_power_supply.html)
- **Auto FTP Transfer** works over Wi-Fi, USB-LAN or phone tethering.
  V [FTP guide](https://helpguide.sony.net/di/ftp_2360/v1/en/contents/auto_transfer.html)
  - It sends all shots, or Protect Only (firmware 2.00).
  - For RAW+JPEG it sends JPEG, RAW or both.
  - Pending files resend later, and the camera can protect a file once it's sent.
- **USB Streaming** makes the camera a UVC webcam. U whether its live view is usable for framing.
- **Camera Remote SDK** supports the camera from v1.10 on, and lists macOS 14.1+.
  V [SDK](https://support.d-imaging.sony.co.jp/app/sdk/en/index.html)
  - The licence forbids sharing or distributing the SDK, so it can't go in a public repo.
    V [licence](https://support.d-imaging.sony.co.jp/app/sdk/licenseagreement/en.html)
  - Camera Remote Command is for corporate customers only.
- **RAW:** compressed, lossless and uncompressed ARW. LibRaw 0.22 (Jan 2026) added the
  camera. V [LibRaw](https://www.libraw.org/node/2861). macOS reads its RAW.
  V [Apple](https://support.apple.com/en-us/127493)

**Ricoh GR IV**
- **Hardware:** about 53 GB of internal memory plus microSD, 14-bit DNG and JPEG, Wi-Fi 6,
  Bluetooth 5.3. USB data is "MTP" only. V [spec](https://www.ricoh-imaging.co.jp/english/products/gr-4/spec/)
- **On a Mac,** Image Capture lists it as "RICOH GR". V [FAQ](https://www.ricoh-imaging.co.jp/english/support/qa/gr-4/index.html)
  - Wi-Fi is off while USB is connected.
  - It charges from a computer only when switched off.
  - The camera can copy internal memory to the card.
- **libgphoto2** added "Ricoh:GR IV (PTP mode)" in 2026.
  V [library.c](https://github.com/gphoto/libgphoto2/blob/master/camlibs/ptp2/library.c)
- **Wi-Fi HTTP API:** the GR III's API at `http://192.168.0.1/v1/…` still answers on the
  GR IV, with two storages. V, but reverse-engineered: [notes](https://www.lucas.io/grid/making-of-grid/)
- **macOS RAW support:** Apple's list doesn't include the GR IV, and DNG support is "basic".

## Detecting a camera on macOS

- **Volumes with `DCIM`** (watching `/Volumes`, or DiskArbitration) catch card readers and
  MSC. This is the most robust path.
- **ImageCaptureCore** (`ICDeviceBrowser`, `ICCameraFile.requestThumbnailData` and
  `requestDownload`) covers PTP/MTP and mass storage, and works alongside `ptpcamerad`. It
  needs a small Swift helper.
  V [docs](https://developer.apple.com/documentation/imagecapturecore/iccamerafile)
  - `requestContentsAuthorization` is unavailable on macOS, per the SDK headers.
- **libgphoto2 / node-gphoto2:** these need exclusive USB access, which `ptpcamerad` blocks,
  and the daemon respawns. node-gphoto2 has been stale since 2024. Avoid.
  V [gphoto FAQ](https://gphoto.sourceforge.io/doc/faq/)
- **"Only new" in other apps**
  - Lightroom Classic matches on capture time and size (since 14.4 the filename no longer
    has to match). [forum](https://community.adobe.com/questions-675/p-files-with-identical-capture-time-file-size-are-now-recognised-as-duplicates-regardless-of-name-982510)
  - Photo Mechanic keeps an ingest history per computer.
  - Complaints: imports over MTP that find "no photos", and false duplicates across time zones.

## Critique: what helps and what doesn't

- **Useless advice** is advice that could apply to any photo. Useful advice says what isn't
  working, why, and what to try next, in place.
  V [Fstoppers](https://fstoppers.com/education/worst-photography-advice-isnt-wrong-its-vague-900345)
- **Feedback centred on intent** works. "Thoughts?" gets personal reactions.
  V [Fstoppers](https://fstoppers.com/critiques/why-arent-getting-useful-feedback-your-photography-904419)
- **Feldman's method:** describe, then analyse, then interpret, then judge. Every
  interpretation must point at something visible. V [handout](https://www2.gvsu.edu/hipshean/resources/Feldman's%20Model%20Crit.pdf)
- **Szarkowski's five headings** (the thing itself, the detail, the frame, time, vantage
  point) name choices, not rules. V [summary](https://journal.falmouth.ac.uk/broughttolight/?p=12)
- **Feedback research:** feedback helps on average (d = .41), but over a third of
  interventions made performance worse. It does worst when it's about the person, not the
  task. V [Kluger & DeNisi 1996](https://cris.huji.ac.il/en/publications/the-effects-of-feedback-interventions-on-performance-a-historical/)
- **Contact sheets:** the pick is "the one where every element worked", not the sharpest
  frame. V [Fstoppers](https://fstoppers.com/education/what-contact-sheets-reveal-about-how-actually-shoot-904775).
  Sharpness and eyes-open scores are the wrong test for street work.
- **Vision-language models as critics**
  - They cover every aspect and repeat themselves. Similarity to human critiques barely
    moves when the image is removed. Their substance rates 1.8–2.6 out of 5 against human
    critiques. V [arXiv 2606.29689](https://arxiv.org/abs/2606.29689)
  - At picking the best photo, the top model scored 68.8% against experts' 79.9%. Shuffling
    the image order dropped it to 51%. V [arXiv 2605.12684](https://arxiv.org/html/2605.12684v1)
  - When they miss a problem they praise or say there's none, and they flag overexposure
    only when it's severe. V [arXiv 2509.18582](https://arxiv.org/html/2509.18582)
  - They are weak at simple geometry. V [arXiv 2407.06581](https://arxiv.org/abs/2407.06581)
  - So exposure, tilt and focus are measured in code and handed to the model, never judged
    by its eye.
- **Crowd aesthetic scores:** NIMA learns one contest site's taste, and LAION's predictor
  carries bias. V [NIMA](https://arxiv.org/pdf/1709.05424), [audit](https://arxiv.org/html/2601.09896v1).
  How one person departs from the crowd can be learned.
  V [Ren et al. 2017](https://openaccess.thecvf.com/content_ICCV_2017/papers/Ren_Personalized_Image_Aesthetics_ICCV_2017_paper.pdf).
  The anchor should be the archive's own finished photos.
- **Products**
  - Culling tools (Aftershoot, Narrative, Lightroom Assisted Culling) are built around faces
    and eyes, and misjudge artistic frames.
  - Imagen needs 2,000+ edits to learn a style.
  - Lightroom has no colour match, and users asked for one in May 2025.
- **Adjacent ideas:** Chess.com's Game Review (key moments, then retry), and Strava's best
  efforts per year.

## What the codebase already has

- **RAW decode** in Match only (`src/lib/match/decode.ts`: dcraw_emu, then sips, then the
  embedded JPEG at :74). Archive import refuses RAW (`src/lib/ingest-batch.ts:93`).
- **Embeddings of any buffer** with `embedBuffer` (`src/lib/embed.ts:27`), and ranking of
  plain Photo objects with `rankSimilarGroup` (`src/lib/similar.ts:129`). The API takes ids only.
- **Subject matte** from RMBG-1.4 (`src/lib/match/regions.ts:49`), chapter fit
  (`chapter-dna.ts:67`) and light read (`light-read.ts`).
- **No horizon, saliency, sharpness map or clipping warning.**
- **No device watching, Electron Notification or Swift helper** in `desktop/`.
- **No LLM anywhere.** Match references are always picked by hand.
