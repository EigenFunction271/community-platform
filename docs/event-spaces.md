# Event templates and event spaces

Each community runs its own installation. The owner chooses which event templates and modules to offer. An event template supplies a starting plan. It does not create registrations, grant roles, or require every gathering to use the same process.

## Choose the community's available formats

In setup, use **Event templates available to organizers** to select the starting formats. These choices are separate from the Meetup and Show & Tell or Build group community template.

| Event template                  | Intended use                                                       | Suggested tools, when enabled |
| ------------------------------- | ------------------------------------------------------------------ | ----------------------------- |
| Build and demo                  | Build together, help others, and share optional demonstrations.    | Projects, Feedback            |
| Discussion and paper club       | Read material, ask questions, and discuss ideas.                   | Readings, Feedback            |
| Creative jam                    | Try creative workflows and share work or techniques.               | Projects, Readings, Feedback  |
| Hands-on workshop               | Follow exercises and produce something useful.                     | Readings, Projects, Feedback  |
| Hackathon and build programme   | Connect preparation, building, mentor contact, and demonstrations. | Projects, Readings, Feedback  |
| Social gathering and roundtable | Meet people and exchange ideas without a required project.         | Feedback                      |

The template supplies editable audience, preparation, and participation text. It does not establish the topic, the host's identity, or a promise that a participant will complete an output. Review the text before publishing.

Older settings without an event-template list remain valid. Existing events without a plan remain valid. A template update does not rewrite those events.

## Enable modules and choose tools for each event

The community module switch and the event's tool choice must both permit a tool.

| Community module          | Dependency      | What it enables                                                                                                                  |
| ------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Events                    | None            | Event publishing and access to event spaces.                                                                                     |
| Projects                  | Member profiles | Project entries with a description, demonstration link, and optional repository link. Event project entries also require Events. |
| Linked sessions           | Events          | Explicit links from one event to other sessions.                                                                                 |
| Readings and shared notes | Events          | Owner-curated papers, exercises, links, and discussion resources.                                                                |
| Event feedback            | Events          | Entries with an audience selected by their author.                                                                               |

Enabling a dependent module also enables its dependency. Disabling Events disables Linked sessions, Readings and shared notes, and Event feedback. Disabling Member profiles disables Projects. Turning a module off does not publish or delete its saved content.

1. Open Events as the owner.
2. Select an **Event template**.
3. Select **Apply template defaults**.
4. Review the audience, prerequisites, participation, host, and cohosts.
5. Choose the enabled tools that this event needs.
6. Review the event's dates, location, registration link, and visibility.
7. Save the event.

Applying defaults keeps the event's identity, dates, registration link, publication choice, and existing planning text. It replaces the suggested tool selection with tools supported by the selected template and enabled community modules. Review your event-specific choices after applying defaults. It does not turn on more community modules.

## Link sessions explicitly

Enable Linked sessions to connect preparation, building, demonstrations, or a later follow-up. Each event can link to at most 12 distinct other event IDs. An event cannot link to itself.

Links are directional. A link from a workshop to a demo night does not add a return link to the workshop. Add that return link separately if it is useful. There is no global program record, shared program membership, inherited registration, or automatic schedule generation.

Each linked event retains its own access rules. A link does not reveal a members-only or draft session to someone who cannot read it. It does not merge event registration or attendance records.

## Keep useful work with the event

Select **Open event space** on an event. The available Project, Reading, and Feedback tabs follow the community modules and the event's tool choices.

Project entries can contain a title, description, demonstration or reference URL, and repository URL. Reading entries can contain a paper, exercise, discussion question, or shared resource. Feedback entries can hold a private reflection, a message to the organizer, or a comment the author chooses to share.

Active members can add projects and feedback when the event permits those tools. The owner curates readings. An account or event registration alone does not grant contribution access.

1. Select the entry tab.
2. Enter a title and the content you want to keep.
3. Add an optional HTTPS link.
4. Choose the audience.
5. Select **Save event entry**.

Titles have a limit of 160 characters. Bodies have a limit of 4,000 characters. URLs have a limit of 500 characters. Links must use HTTPS without a username or password. Only a project entry can contain a repository URL. A link stores a reference; it does not upload or copy the linked resource.

Projects and readings start with the Private audience. Feedback starts with the Organizers audience. Review that choice before saving. Private profile application answers are separate from event entries.

Entries remain after the event ends. The end date does not delete them or turn them into public content. They remain subject to the event's visibility, module settings, and entry audience. Authors can edit their own entries while they have the required access. A verified author can remove their own entry by its ID and current revision even after membership, publication, or module access is withdrawn. This removal exception does not grant read or edit access. A save checks the current revision so an old browser tab cannot silently overwrite a newer edit.

Adding a project, reading, or feedback entry does not register a person, record a check-in, confirm attendance, or add public contribution credit. Organizer confirmation remains a separate action.

## Choose who can read an entry

The current installation has one owner. In this guide, organizer access means that owner. There is no additional moderator role yet.

| Audience   | Who can read it, after the event's own access checks                                            |
| ---------- | ----------------------------------------------------------------------------------------------- |
| Private    | The author only. The owner cannot read another person's private entry.                          |
| Organizers | The author and the community owner. Other members cannot read it.                               |
| Members    | Active community members and the owner.                                                         |
| Public     | People who can read the published event, including anonymous visitors when the event is public. |

A Public entry does not make a members-only event public. A draft event also stays private to its authorized owner. Reading an entry does not grant permission to change it.

The owner curates reading resources. Registering for an event does not grant reading-curation access. The owner can hide or restore shared Members and Public entries that they are permitted to read. Moderation does not grant access to other people's Private entries. Authors can still manage their own entries. Editing a hidden entry does not remove its moderation state. Shared entries from inactive or removed members disappear for ordinary readers. The owner can still read and moderate those shared entries. Private entries remain author-only.

## Preview, connected storage, and verification

Preview mode stores synthetic local examples in the browser. It does not prove provider permissions or preserve content across devices. Connected installations persist entries in the selected backend. The other backend is not a fallback when a request fails.

Use synthetic people and events for checks. Verify that another member and the owner cannot read an author's Private entry. Verify the Organizers and Members audiences separately. Then test anonymous Public reads, owner moderation, author edits and removal, module disablement, linked-event access, and entries after an event end date.

Follow [local verification](testing.md) for the supported test commands. A passing local check does not prove hosted sign-in, production deployment, or a live Luma connection.
