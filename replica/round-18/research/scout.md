# Scout research: planning a shoot (sun, moon, light, shadows, weather, places)

127 verbatim quotes in `scout.csv`, every one checked by script against the saved page text in `scout_raw/`. Read 2026-12-06. Reddit was not tried (it answers 403 here). No public feature-request board with vote counts was reachable for any of these tools, so no vote counts appear below.

Source types: writer reviews and articles (Space.com, TechRadar, Fstoppers, Nature TTL, ExpertPhotography, Improve Photography, DIYPhotography, On Landscape, jmpeltier.com), comments under those articles, the Nature Photographers Network forum (NPN) and RF Shooters forum, Hacker News, vendor help pages (TPE, Sunsethue), and usability research (NN/g, Purdue, Microsoft).

## Ranked themes

Sorted by number of independent source types, then quotes. "Thin" means under 3 quotes or one source type.

| # | Theme | Quotes | Source types | Tools |
|---|---|---|---|---|
| 1 | sunset_quality_forecast: forecasts of sunset colour are not trusted | 9 | 5 | 9 |
| 2 | light_on_the_spot: when light actually reaches the place you'll stand | 11 | 4 | 7 |
| 3 | desk_then_field: plan at the desk, use the phone on site | 11 | 4 | 9 |
| 4 | fog_forecast: fog and mist are wanted, and hard to predict | 8 | 4 | 4 |
| 5 | fragmented_toolkit: three or four apps for one shoot | 6 | 4 | 6 |
| 6 | steep_learning_curve | 8 | 3 | 3 |
| 7 | shadow_data_trust: shadow maps look sure even when the data is wrong | 8 | 3 | 4 |
| 8 | weather_forecast_trust: one number, wrong place | 6 | 3 | 4 |
| 9 | condition_alerts: tell me when it lines up | 5 | 3 | 3 |
| 10 | horizon_cloud: cloud by layer, toward the sun | 4 | 3 | 3 |
| 11 | tides | 3 | 3 | 2 |
| 12 | simple_beats_suite: the simpler app wins for most | 5 | 2 | 3 |
| 13 | night_vision_red_mode | 5 | 2 | – |
| 14 | offline_maps | 4 | 2 | 4 |
| 15 | see_it_not_numbers: pictures over azimuth figures | 4 | 2 | 3 |
| 16 | time_control: scrubbing time | 4 | 2 | 2 |
| 17 | glanceable_forecast | 4 | 2 | 2 |
| 18 | line_of_sight | 3 | 2 | 4 |
| 19 | clutter (thin: one source type) | 4 | 1 | 3 |
| 20 | outdoor_screen_and_battery (thin: research only) | 4 | 1 | – |
| – | Thin, 1–2 quotes each: 3d_view_clunky, ar_accuracy, plan_by_light, location_privacy, alignment_planning_fast, moon_aware_darkness, portrait_only_phone | 11 | – | – |

**1. Sunset-quality forecasts aren't trusted.** Photographers want a forecast, but the people who test them (a former NWS forecaster, owners of four apps at once, a blogger who compared two side by side) say the scores fail.
> "There are apps out there for sunsets etc but honestly I would never rely on them, at most I would use them as an additional tool for more info." ([NPN AMA with a photographer and former forecaster, 2023-09-28](https://community.naturephotographers.network/t/i-m-stan-rose-ask-me-anything/36970))

> "Fotocast, Clear Outside and Alpenglow all failed at prediction. Actually Clear didn't predict the high clouds. MySunset app predicted a 94% for a great sunset." ([Fstoppers comment](https://fstoppers.com/landscapes/6-most-valuable-smartphone-apps-landscape-photographers-639816))

**2. When light reaches the spot.** Sunrise time is not the time the sun hits your rock. Terrain shadows that show this are the most praised feature in the whole set.
> "What I was not obtaining was the TOD of the sunrise hitting a specific GPS spot." ([NPN, 2024-05-17](https://community.naturephotographers.network/t/the-photographers-ephemeris-update/41332))

> "I hate wandering into a valley for golden hour only to find that sun has already set!" ([Hacker News, 2022-01-07](https://news.ycombinator.com/item?id=29832634))

**3. Plan at the desk, use the phone on site.** Pros scout with Google Earth and TPE on a big screen, then switch to a phone (PhotoPills AR) on location. No single tool spans both.
> "I prefer PhotoPills' AR mode in the field, while I like to use Planit for in-advance planning. It also allows me to save offline maps, which is important when I travel." ([Fstoppers, 2023-08-13](https://fstoppers.com/astrophotography/gamechanger-planning-your-night-photography-638314))

> "When on site, I use PhotoPills, as it has similar to ephemeris tools built in to it and with its augmented reality, I can determine the path of the sun or moon and when the scene/subject will have light, or where I might want to be to use the moon, let’s say, in my shot." ([NPN AMA with a professional photographer, 2024-02-13](https://community.naturephotographers.network/t/i-m-brenda-tharp-ask-me-anything/38940))

**4. Fog and mist.** Wanted, rarely forecast for photographers. People fall back on dew point, wind and luck.
> "I mostly care about colorful sunsets and low fog for example. I can never predict the fog levels here in the Bay Area so it’s mostly just look and go for me." ([NPN, 2023-09-28](https://community.naturephotographers.network/t/i-m-stan-rose-ask-me-anything/36970))

> "Most weather services only warn about dangerous fog (highway advisories, airport delays). FogIndex does the opposite — it looks for the kind of soft, cinematic valley and river fog that photographers dream about, and scores each morning on a 0–100 scale." ([NPN resource post by FogIndex's developer, 2026-02-09](https://community.naturephotographers.network/t/fog-app-for-nature-photographers/49716))

**5. Too many apps per shoot.**
> "Work out which of those is costing you shots, then take the app that solves it. Most landscape photographers end up running three or four of them together." ([ExpertPhotography, updated 2026-08-19](https://expertphotography.com/12-most-useful-landscape-photography-apps/))

> "PhotoPills doesn't cover everything – I rely on other apps like Clear Outside and Windy to check for weather, cloud, and hints of mist." ([TechRadar, 2023-08-11](https://techradar.com/computing/websites-apps/i-review-cameras-for-a-living-and-this-app-has-made-me-a-better-photographer))

**6. Steep learning curve** (mostly PhotoPills and PlanIt).
> "There’s so much in PhotoPills that it can take many months, and even years, to fully learn to use it properly, much like a camera." ([Space.com review, 2023-06-16](https://www.space.com/photopills-app-review))

> "I've discovered a few of its features simply by accidentally holding my finger down too long, or tapping on something that I wasn't aware also functioned as a button." ([Fstoppers comment](https://fstoppers.com/apps/apps-you-need-plan-photos-461374))

**7. Shadow data trust.** Shadow maps miss trees, guess building heights and drop terrain outside the view, and they show all of it with the same confidence. People ask to be told where the data is weak.
> "It'd be more useful if they explained why some of the data is so inaccurate, so you could decide what to trust and what not to." ([Hacker News, 2024-05-31](https://news.ycombinator.com/item?id=40536858))

> "Unfortunately it doesn’t seem to take into account terrain outside of the viewport." ([Hacker News, 2022-01-07](https://news.ycombinator.com/item?id=29835854))

**8. Weather forecasts: one value, for the wrong place.**
> "The core problem is that weather services just offer us values like five degrees, rainfall or not, maybe with a probability as a percentage. Some apps offer us even a probability for fog. But, we don’t get more than one version of the weather forecast." ([Fstoppers, 2022-01-02](https://fstoppers.com/landscapes/why-weather-apps-are-not-accurate-enough-my-landscape-photography-591215))

> "I want info that tells me precisely what the weather will be in one tiny little spot." ([Fstoppers comment](https://fstoppers.com/landscapes/why-weather-apps-are-not-accurate-enough-my-landscape-photography-591215))

**9. Alerts when conditions line up.** Wanted, but alerts have to earn trust before anyone sets an alarm by them.
> "In short, it’s a “set it and forget it” system — you tell it where you like to shoot, and it wakes you up only when it’s worth getting out of bed for." ([NPN, 2026-02-09](https://community.naturephotographers.network/t/fog-app-for-nature-photographers/49716))

> "However, in its current state it lacks customization and it's not ready for my blind trust in waking me up when the conditions are a match." ([Fstoppers review of WeatherScout, 2018-09-26](https://fstoppers.com/apps/get-notified-when-weather-prime-photography-fstoppers-reviews-weatherscout-app-292343))

**10. Cloud toward the sun, by layer.** For sunset colour, overhead cloud matters less than low cloud on the horizon in the sun's direction and high cloud above it.
> "The biggest problem I found with weather forecasting is that most people want to know whether it's cloudy/raining overhead. I want to know if it's cloudy and raining somewhere near the horizon :D" ([Hacker News, 2026-10-05](https://news.ycombinator.com/item?id=49971887))

> "For sunrise and sunset photography, Multi-level Cloud Cover can help you assess where higher clouds might catch the warm light, and whether lower clouds may block the Sun near the horizon." ([TPE help centre](https://photoephemeris.com/en/help/tpe-web/photo-wx-weather-forecasting-for-photographers-in-tpe-web/))

**11. Tides** (3 quotes from 3 source types, so just above thin).
> "Another factor to consider in planning the timing of a trip to Acadia are the tides. Consult a Bar Harbor tide chart to get the days in July where the tide is at  a level you like at sunrise." ([NPN, 2021-06-07](https://community.naturephotographers.network/t/planning-a-trip/22118))

**12. The simpler app wins for most.**
> "It's not cluttered with all those extra features which ultimately makes it easier to use and understand. Bigger isn't always better." ([jmpeltier.com, 2020-12-15](https://www.jmpeltier.com/photopills-vs-tpe/))

**13. Night vision.** Eyes take 20–30 minutes to adapt. An app's own red mode doesn't cover anything outside the app.
> "However, be aware that this is only within the app. Once you go back to your phone's main menu, it will be at full color." ([Space.com, 2026-10-20](https://www.space.com/stargazing/skywatching-kit/red-light-white-light-how-to-preserve-your-night-vision-while-using-stargazing-apps))

**14. Offline.**
> "However, when offline, elevations disappear and maps don’t seem to load, so plan ahead by taking screenshots if you plan to be outside of cellular service and will want to reference the app." ([Improve Photography, 2016](https://improvephotography.com/41944/planit-photographers-androids-answer-photopills/))

**15–18, briefly.**
- **See it, not numbers:** "This makes planning shots a lot easier than trying to imagine 38 degrees of elevation at a bearing of 265 degrees, which is all some competing resources provide as guidance." ([Fstoppers, 2019](https://fstoppers.com/apps/five-most-useful-apps-planning-photos-336449))
- **Time control:** "Sweeping through times or jumping back to a certain point are clunky." ([Fstoppers, 2020](https://fstoppers.com/apps/apps-you-need-plan-photos-461374))
- **Glanceable forecast:** "With just a glance at the three colored bars under the map, I can easily tell whether a shot will be possible." ([Fstoppers on Astrospheric, 2019](https://fstoppers.com/apps/five-most-useful-apps-planning-photos-336449))
- **Line of sight:** "However, you’ve probably noticed that moving the pins back and forth requires a little trial and error work." ([TPE tutorial](https://photoephemeris.com/en/help/photo-ephemeris-web/using-photo-ephemeris-web-part-3-geodetics-and-sightlines))

**Outdoors (glare, gloves, one hand, dark).** Evidence is uneven:
- **Dark adaptation** is well covered (theme 13).
- **Glare** comes only from research. In bright light, dark versus light text made no measurable difference to reading, but at night small text in dark mode read worse ([NN/g](https://www.nngroup.com/articles/dark-mode/)). Microsoft's outdoor tests found reflections were least with black-on-white ([Microsoft Learn](https://learn.microsoft.com/en-us/windows/win32/sensorsapi/examples-of-light-aware-user-interfaces)).
- **Battery:** a dark UI at full brightness saves 39–47% of display power on OLED phones ([Purdue](https://www.purdue.edu/research/features/stories/dark-mode-may-not-save-your-phones-battery-life-as-much-as-you-think-but-there-are-a-few-silver-linings)).
- **AR inaccuracy:** the evidence is TPE's own admission that the compass "may be adrift by many tens of degrees" ([TPE help](https://photoephemeris.com/en/help/tpe-for-ios/using-ar-in-tpe)).
- **Gaps:** I found no user quotes on battery drain, gloves or one-handed use in reachable sources. These are gaps, not findings.

**Which is easiest for a hobbyist, per writers.**
- TPE is the easiest for basic sun and moon work: "by far easier to learn" ([jmpeltier](https://www.jmpeltier.com/photopills-vs-tpe/)); "the best and easiest" ([Fstoppers 2021](https://fstoppers.com/landscapes/4-best-apps-planning-photoshoots-566143)).
- PhotoPills is easier than PlanIt among the deep suites ([Fstoppers 2023](https://fstoppers.com/astrophotography/gamechanger-planning-your-night-photography-638314)).
- One HN user found Sun Surveyor "much easier to handle than the similar and IMHO overhyped PhotoPills" ([HN](https://news.ycombinator.com/item?id=34338136)).

## What each tool does well

- **TPE (web, iOS).** It opens on the map. "When you launch TPE you'll be taken straight to the map showing the sun & moon data." ([jmpeltier](https://www.jmpeltier.com/photopills-vs-tpe/)) Date and place are easy to change: "It’s as easy as clicking and dragging a pushpin to change the location, while the date can easily be adjusted." ([Fstoppers](https://fstoppers.com/apps/apps-you-need-plan-photos-461374)) The web app also has a free desktop tier.
- **TPE 3D / TPE Web 3D.** It shows light on real terrain. "The ability to watch a sunrise at anytime in the future or past, with light illuminating the actual topography of your planned shooting location, is a huge step forward." ([Nature TTL](https://naturettl.com/?p=8763)) A user checked it in the field: "Today proved to be spot on with in a few minutes of the sun actually hitting the exact GPS location." ([NPN](https://community.naturephotographers.network/t/the-photographers-ephemeris-update/41332)) The weak points are clunky navigation and coarse coastlines.
- **PhotoPills.** The draws are AR and the planner. "still the most useful example of augmented reality I've seen in a smartphone app" ([TechRadar](https://techradar.com/computing/websites-apps/i-review-cameras-for-a-living-and-this-app-has-made-me-a-better-photographer)). The time bar lets you "scroll through the evening to see how everything is going to shift minute-by-minute" (same). On alignments, one reader "planned a trip to capture the moonrise behind a lighthouse tomorrow in seconds" ([jmpeltier comment](https://www.jmpeltier.com/photopills-vs-tpe/)). It is a one-time purchase.
- **PlanIt Pro.** Previsualising before you go: "It has both AR and VR modes so you get an idea of how the scene is going to look before you get to the location." ([Fstoppers comment](https://fstoppers.com/apps/five-most-useful-apps-planning-photos-336449)) It also has "clear view" line of sight, tides and offline maps. It is less intuitive than PhotoPills.
- **Sun Surveyor.** Easier than PhotoPills for one HN user (above).
- **Sun Seeker.** Compass plus map mode at a low one-time price. A user approved that it "doesn’t try to paint shadows (which I think would be error-prone anyway for most locations)" ([HN](https://news.ycombinator.com/item?id=40534536)).
- **PeakFinder.** "Its easy to use, and gives a very good idea how the scene will look like." ([Fstoppers comment](https://fstoppers.com/apps/five-most-useful-apps-planning-photos-336449))
- **Clear Outside.** A plain table that splits cloud into layers. "The app shows a simple table with probabilities, which serves its purpose effectively." ([Fstoppers 2023](https://fstoppers.com/landscapes/6-most-valuable-smartphone-apps-landscape-photographers-639816)) Accuracy reports are mixed.
- **Astrospheric.** Three coloured bars you can read at a glance (above). It covers North America only.
- **Sunsethue.** A ray-based sunset model with an experimental "horizon clouds" metric and an uncertainty metric ([whitepaper](https://sunsethue.com/whitepaper)). These are vendor claims, not tested here.
- **Alpenglow.** I found no praise on a reachable page. In one Fstoppers comment it is among the apps that "failed at prediction".
- **Google Earth.** "Scouting a location from your desk kills more wasted trips than any other tool here." ([ExpertPhotography](https://expertphotography.com/12-most-useful-landscape-photography-apps/)) Its gap is views from the ground where there is no Street View ([NPN AMA](https://community.naturephotographers.network/t/i-m-brenda-tharp-ask-me-anything/38940)).
- **ShadeMap** (not on the list, but it came up). "The pseudo-3D view with shadow rendering helps tremendously in previsualising a photo." ([HN](https://news.ycombinator.com/item?id=29834682))
- **Locationscout.** No user or writer evidence was read this session.

## Asked for by name

No vote counts were available: PhotoPills' site blocks automated reads, and TPE takes feedback through a Help button rather than a public board.

- The time sunlight hits a specific point, not sunrise time ([NPN 2024](https://community.naturephotographers.network/t/the-photographers-ephemeris-update/41332)).
- Cloud and rain near the horizon toward the sun ([HN 2026](https://news.ycombinator.com/item?id=49971887)). Sunsethue lists "horizon clouds" as experimental.
- A fog trigger: "Mist/fog...would be nice if this had additional triggers, so say visibility below a certain amount." ([Fstoppers comment](https://fstoppers.com/apps/get-notified-when-weather-prime-photography-fstoppers-reviews-weatherscout-app-292343))
- Alerts days ahead, even if less accurate (same thread).
- A local accuracy index for shadow data ([HN](https://news.ycombinator.com/item?id=40532893)).
- Rotate the map so sunlight comes from the bottom of the screen ([HN](https://news.ycombinator.com/item?id=29858346)).
- Slow-motion scrubbing near sunrise and sunset ([HN](https://news.ycombinator.com/item?id=29831751)).
- A geo-tagged calendar event from a plan ([Fstoppers 2020](https://fstoppers.com/apps/apps-you-need-plan-photos-461374)). A commenter says PhotoPills already has this.
- Milky Way visibility that accounts for moonrise and moonset, not just phase ([Space.com](https://www.space.com/photopills-app-review)).
- International coverage for Astrospheric; tides without a subscription (Windy) ([Fstoppers comments](https://fstoppers.com/landscapes/6-most-valuable-smartphone-apps-landscape-photographers-639816)).
- All weather-dependent photo chances in one place ([HN 2026](https://news.ycombinator.com/item?id=46569776)).

## Ideas for Colour Archive

These fit Scout's current shape: Mac-served, local-first, one user, dark and quiet.

1. **"Sun here" times for the pin.** Use the terrain and building shadow Scout already renders to work out the first and last minute of direct sun on the pinned spot. Show it as one line ("Sun here 07:05–18:41") and two ticks on the colour bar. Evidence: light_on_the_spot, plan_by_light.
2. **Horizon strip** *(beyond any of these tools)*. For sunrise and sunset in the week of sky, sample low, mid and high cloud along the sun's azimuth out to about 200 km, from the same per-point forecast already used. Draw it as three thin bands ("low on horizon", "high overhead") instead of a quality %. Evidence: horizon_cloud, sunset_quality_forecast, weather_forecast_trust.
3. **Show the spread, not one number.** Where two or three weather models disagree on cloud or fog, show a band and the word "unsure" rather than a single figure. Evidence: weather_forecast_trust ("more than one version of the weather forecast"), sunset_quality_forecast.
4. **Shadow confidence** *(beyond)*. Hatch or dim the shadow wherever building heights are defaults or there is no tree data. Add a quiet corner note ("heights estimated here"). Always include terrain outside the viewport when casting shadows. Evidence: shadow_data_trust, plus TPE's own "marginal" sightline segments as precedent.
5. **Watches that watch conditions.** Extend kept spots and watches with two presets:
   - "Fog likely": dew-point spread of 2 °C or less and light wind at dawn.
   - "High cloud, clear horizon" at sunset.

   The Mac checks and the phone gets the note. Afterwards, one tap ("fog? yes / no") is stored locally so each spot's thresholds tune themselves. Evidence: condition_alerts, fog_forecast.
6. **Take this plan.** On the Mac, one action caches everything the phone needs for that pin and date: basemap and terrain tiles, sun, moon and shadow times, the horizon profile, and a weather snapshot. The phone then works with no signal. Evidence: desk_then_field, offline_maps (PlanIt loses elevations offline; geodetics don't work offline).
7. **Ridge solver.** Drop a second pin and Scout draws the sightline, with visible and hidden parts, and states when the sun or moon clears the ridge ("Sun clears ridge 07:12"). This replaces moving pins by trial and error. Evidence: line_of_sight.
8. **Red night view.** A true red-on-black Scout, sheet and text included, at a larger text size (NN/g: small dark-mode text reads worst at night). Add a one-line pointer to the iOS colour-filter shortcut, since an app can't redden notifications. Evidence: night_vision_red_mode, outdoor_screen_and_battery.
9. **Scrubber that slows at the edges.** Ease into slow motion within about 20 minutes of sunrise and sunset, and snap to key moments. Add an optional "light from below" map rotation. Evidence: time_control, see_it_not_numbers.
10. **Same light again** *(beyond)*. For one of Luca's placed photo pins, take its capture time, work out the sun's azimuth and altitude, and list the dates in the next year when the light at that spot matches. Each date can become a watch. No tool here matches light from your own past photo. Evidence: alignment_planning_fast, plan_by_light, see_it_not_numbers.

## Unreachable

- Reddit: not tried, per instructions (403 here).
- PetaPixel (403 to curl and WebFetch):
  - https://petapixel.com/2026/03/30/free-photography-tool-wants-to-be-a-landscape-photographers-best-friend
  - https://petapixel.com/2023/05/16/new-app-skylight-forecast-predicts-great-sunsets-and-golden-hour-light
  - https://petapixel.com/photopills/
- Fred Miranda forums (403 to curl and WebFetch):
  - https://www.fredmiranda.com/forum/topic/1957627/
  - https://www.fredmiranda.com/forum/topic/1177233/0&year=2012
- Shotkit (403):
  - https://shotkit.com/top-sun-tracker-apps/
  - https://shotkit.com/photopills-review/
- Have Camera Will Travel (403): https://havecamerawilltravel.com/photographer/apps-for-tracking-the-sun/
- PhotoPills user guide (403): https://www.photopills.com/user-guide/night/night-ar
- Alpenglow reviews (403):
  - https://alpenglowapp.com/reviews
  - https://alpenglowapp.com/reviews.md
- Stargazers Lounge (403):
  - https://stargazerslounge.com/topic/255020-clear-outside
  - https://stargazerslounge.com/topic/391871-bbc-weather/
- IceInSpace forum (timed out):
  - http://www.iceinspace.com.au/forum/archive/index.php/t-187001.html
  - https://www.iceinspace.com.au/forum/archive/index.php/t-186366.html
- AstroBin forum (JavaScript-only, empty page): https://app.astrobin.com/forum/topic/243478/how-do-you-get-a-reliable-weather-forecast-before-a-session
- Pentax Forums (403): https://www.pentaxforums.com/forums/173-general-photography/488161-decided-create-yet-another-service-planning-moon-shots.html
- AlternativeTo (403):
  - https://alternativeto.net/software/photopills
  - https://alternativeto.net/software/sun-surveyor
- Sky & Telescope (403): https://skyandtelescope.org/stargazing-and-observing/stargazers-corner/red-light-filter-for-iphone/
- Amateur Photographer via PressReader (empty, JavaScript wall): https://www.pressreader.com/uk/amateur-photographer/20180310/282333975407968
- Android Central forum (empty): https://forums.androidcentral.com/threads/preventing-phone-shut-down-during-cold-weather-photography.1016713
- TPE help, 404: https://photoephemeris.com/en/help/general/sunrise-etc-is-incorrect
- NPN topics 51034, 46623 and 44511 (no public post stream, likely members-only).
- UbiComp 2016 paper on phone input in the cold (PDF downloaded, text not extractable): https://zhannina.github.io/papers/ubicomp16a.pdf
- Digital Camera World: no relevant article surfaced in search, so none was read.

## Sample

| Source type | Rows |
|---|---|
| Writer reviews and articles | 55 |
| Comments under articles (Fstoppers, jmpeltier) | 24 |
| Forums (NPN 18, RF Shooters 1) | 19 |
| Hacker News | 15 |
| Vendor docs (TPE help and release notes, Sunsethue) | 10 |
| Usability research (NN/g, Purdue, Microsoft) | 4 |
| **Total** | **127** |

By date: 51 rows from 2023 or later, 27 from 2020–22, 13 from 2019 or earlier, and 36 undated (mostly article comments, whose dates aren't shown). By kind: 36 praise, 33 hate, 21 missing, 21 principle, 16 unsolved. The most-cited tools are PhotoPills (32 rows), TPE across its versions (28), Clear Outside (11) and ShadeMap (9).
