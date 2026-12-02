# The Burrow

A family portal and kitchen wall dashboard.

- Wall screen: `http://<home-assistant-ip>:7780/panel` (no login needed on the home network)
- Family portal: `http://<home-assistant-ip>:7780/`. The first parent sign-in is printed in the app's **Log** tab on first start.

## Options

- **timezone**: for the calendar and the day's rollover.
- **house_name**: the name shown on the wall.
- **demo_mode**: shows a sample family until yours is set up. Turn it off to start clean.
- **connect_home_assistant**: lets the house map, music and weather use this Home Assistant. No token is needed.
- **weather_entity**: the weather entity for the header.

Data lives in the app's own storage, so it's kept across updates and included in Home Assistant backups.
It doesn't open in the sidebar: The Burrow expects to be at the root of its own address.
