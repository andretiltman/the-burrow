# The Burrow

A family portal and kitchen wall dashboard.

- Family portal: **The Burrow** in the Home Assistant sidebar. Everyone is signed in as their own Home Assistant user; there is no separate Burrow login.
- Wall screen: `http://<home-assistant-ip>:7780/panel` (no login needed on the home network).
- A plain browser tab: `http://<home-assistant-ip>:7780/`, then **Sign in with Home Assistant** (set `ha_external_url` first).

## Your family

List everyone in the **family** option (Configuration tab, YAML mode), for example:

```yaml
family:
  - name: Andre
    username: andre
    role: parent
    ha_person: person.andre_tiltman
  - name: Kate
    username: kate
    role: child
    ha_person: person.kate
```

Each start applies it: new people are added, and anyone not listed (such as the sample family) is switched off, never deleted. Each person signs in as the Home Assistant user behind `ha_person` (default `person.<username>`). A kid's `username` should match their HomeSchool username, so the wall shows their face. Links are read from Home Assistant every 10 minutes, and again when someone new signs in. Someone whose Home Assistant user isn't linked to anyone sees a note saying so.

## Options

- **timezone**: for the calendar and the day's rollover.
- **house_name**: the name shown on the wall.
- **demo_mode**: shows a sample family until yours is set up. Turn it off to start clean.
- **connect_home_assistant**: lets the house map, music and weather use this Home Assistant, and turns on Home Assistant sign-in. No token is needed.
- **weather_entity**: the weather entity for the header.
- **wall_nets**: which addresses may use the wall's buttons (tick a task, add an event, the note). `private` means any device on your home network.
- **homeschool_url** and **homeschool_key**: your HomeSchool app's address (e.g. `http://192.168.8.21:5082`) and its integration key (`INTEGRATION_API_KEY` in HomeSchool's `.env`). The wall then shows each kid's points and today's tasks, and kids can tick tasks off there; a parent still approves them in HomeSchool. Left empty, the wall shows a sample family while demo mode is on.
- **ha_external_url**: Home Assistant's address as your browser reaches it (e.g. `http://homeassistant.local:8123`). Needed only for **Sign in with Home Assistant** on a plain tab; the sidebar works without it.

Data lives in the app's own storage, so it's kept across updates and included in Home Assistant backups.
Burrow passwords are still printed in the app's **Log** tab on first start, as a fallback.
