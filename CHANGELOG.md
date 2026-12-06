# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions
follow [Semantic Versioning](https://semver.org/). This file is generated at
each release from the Conventional Commits: do not edit it by hand.

## [0.1.0] - unreleased

### Added

- One device per followed Swedish station (three in the form and up to 10 more with the "Add a station" button, typed by signature or by name, filtered by train product or operator and by direction): the next train as text with its delay and platform, the wait of the next two trains and the delay of the next one, in real time, from the open API of Trafikverket.
- On each station device, the messages of its screens, announcements and platform signs: in one line, and the number under way.
- Scene triggers: train leaving soon (2 to 30 minutes before, on the forecast), train cancelled, train delayed (5, 10, 15 or 30 minutes), platform changed, message published and message over.
- Scene actions: read the next trains of a station (with delay and platform), and read the messages of a station, each with a ready-made sentence.
- Dashboard widgets: the departure board of one or several stations, with delays, platform changes and cancelled trains highlighted (any station can be typed in the widget); the messages of your stations, or of the screens of every Swedish station.
- Configuration actions: test the connection, find a station by name (with its signature), add, list and remove stations, and a diagnostic written to the Logs tab (never the key).
- Cloud transport: the open API of Trafikverket (data under CC0) with a free personal key; one request per followed station every 30 seconds to 5 minutes, messages every 5 minutes, under a budget of 150 requests per 5 minutes; the stations kept in /data. Never tested with a real key so far.
- English, French, German and Spanish everywhere: settings, devices, widgets, scenes and documentation.

[0.1.0]: https://github.com/William-De71/gladys-trafikverket-train/releases/tag/v0.1.0
