# DigiMuziek AI Spotter for LastWave

Tells you when Deezer has flagged the track you're playing as AI music. A plugin for [LastWave Desktop](https://github.com/Clash-Projects) 3.0.0 or newer.

![Notification card in LastWave](previews/1.jpg)

## What it does

- **Automatic check.** Each new track is looked up on Deezer. You only see a notification when there is an AI flag.
- **Manual check.** Right-click a track and choose **Check for AI (Deezer)**. This always shows a result.
- **Mini player.** A small badge replaces the full card. Hover for details, click to hide.

| Card | Badge | Meaning |
| --- | --- | --- |
| AI music according to Deezer | `AI` | Deezer flagged this exact artist and album |
| Possibly AI music (Deezer) | `AI?` | Artist found and flagged, but not through an exact album match |
| No AI flag on Deezer | `OK` | Found, no flag (manual check only) |
| Unknown: no reliable match on Deezer | `?` | No reliable match (manual check only) |

## Install

Install it from the LastWave Store once it is listed there. To install it by hand, download this repository, then go to **Store → Install Local → Choose Folder** and pick the folder that contains `manifest.json`.

**Restart LastWave after installing or updating.** LastWave 3.0.0 doesn't start the script of a newly installed snippet until then.

## Privacy

The plugin sends the **artist, album and title** of the track you play or check to `digimuziek.nl`, which looks them up on Deezer. The lookup goes through that server because Deezer doesn't accept these requests directly from other apps.

- No account details, cookies or identifiers are added to the request.
- The server caches results without any information about who asked. A short-lived counter with hashed IP addresses limits the number of lookups.
- As with any website, the web host's access logs may contain your IP address and the requested URL.
- Album names of up to 500 tracks are stored locally in LastWave to improve matching.

Don't want this? Switch the plugin off and it stops sending lookups right away. The menu item stays visible until you restart LastWave, but does nothing.

## Limitations

- The result is **Deezer's** assessment, not proof. No flag doesn't mean a track is free of AI.
- Deezer flags albums, not individual tracks.
- When several artists share a name, the plugin prefers "unknown" over a wrong accusation.
- It relies on an unofficial Deezer endpoint, which can change or stop working.

Not affiliated with Deezer, YouTube or LastWave. Made by [DigiMuziek](https://www.digimuziek.nl).

Licensed under the [MIT License](LICENSE).
