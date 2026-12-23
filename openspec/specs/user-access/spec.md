# user-access Specification

## Purpose

Let only people approved by an administrator of the configured log channel use the bot, and let administrators manage them from Telegram.

## Requirements

### Requirement: Approval before any use

The bot SHALL check the Telegram user ID before every message, command, reply and button outside the admin chat. Only approved people SHALL reach the request flows. If the access archive cannot be read, the update SHALL fail without reaching them.

#### Scenario: First contact

- **WHEN** an unknown person writes to the bot in private or presses an old button
- **THEN** a pending record is saved, one card with approve and refuse buttons is sent to the admin chat, and the person is told to wait

#### Scenario: Waiting, refused or excluded

- **WHEN** a person who is not approved uses any command, reply or button
- **THEN** they receive a short explanation, no request is read or written, and administrators are not notified again

#### Scenario: Administrator

- **WHEN** an unknown person who administers the log channel writes to the bot
- **THEN** they are approved immediately

#### Scenario: Group chat

- **WHEN** a person who is not approved sends a command in a group
- **THEN** the bot invites them to write in private and opens no access request

### Requirement: Administrative decisions

Only administrators of the log channel SHALL approve, refuse, exclude, readmit or add people. A repeated decision SHALL NOT send a second notice. Approval and refusal SHALL be notified to the person; exclusion SHALL be silent and SHALL NOT cancel requests already sent. Administrators SHALL NOT exclude themselves.

#### Scenario: Unauthorized button

- **WHEN** a channel member who is not an administrator presses an access button
- **THEN** nothing changes and they are told that only administrators can use it

### Requirement: User panel

`/utenti` SHALL open in private a paged list with name, username and ID, split into active, waiting and excluded people. In the admin chat it SHALL only publish a link to the private panel. Exclusion SHALL require confirmation.

#### Scenario: Add someone who never started the bot

- **WHEN** an administrator selects a person with the Telegram picker
- **THEN** the person is approved by ID and, if the bot cannot write to them, the administrator receives the bot link to forward

### Requirement: Existing users keep access

Release preparation SHALL approve every numeric Telegram ID found in requests, follows and issues that has no access record yet, and SHALL leave existing records unchanged.

#### Scenario: Excluded person with old requests

- **WHEN** preparation runs again after a person was excluded
- **THEN** the person remains excluded
