import {
  applyEventTemplate,
  emptyEventPlan,
  eventTemplateIds,
  eventTemplates,
  eventToolIds,
  type EventTemplateId,
} from "../../../shared/event-templates.ts";
import type { EventInput, EventRecord } from "../../../shared/features.ts";
import type { CommunityConfig } from "../../../shared/community.ts";
export function EventPlanFields({
  event,
  config,
  events,
  onChange,
  busy,
}: {
  event: EventInput;
  config: CommunityConfig;
  events: EventRecord[];
  onChange: (event: EventInput) => void;
  busy: boolean;
}) {
  const plan = event.plan ?? emptyEventPlan(),
    enabled = config.eventTemplates ?? eventTemplateIds;
  function edit(update: Partial<typeof plan>) {
    onChange({ ...event, plan: { ...plan, ...update } });
  }
  const choices = eventTemplateIds.filter(
    (id) => enabled.includes(id) || plan.template === id,
  );
  return (
    <fieldset className="event-plan fields" disabled={busy}>
      <legend>Event format and tools</legend>
      <div className="field-row">
        <label>
          Event template
          <select
            aria-label="Event template"
            value={plan.template}
            onChange={(e) =>
              edit({ template: e.target.value as typeof plan.template })
            }
          >
            <option value="custom">Custom event</option>
            {choices.map((id) => (
              <option key={id} value={id}>
                {eventTemplates[id].title}
                {!enabled.includes(id) ? " (existing template)" : ""}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="button secondary"
          disabled={plan.template === "custom"}
          onClick={() =>
            onChange(
              applyEventTemplate(
                event,
                plan.template as EventTemplateId,
                config.modules,
              ),
            )
          }
        >
          Apply template defaults
        </button>
      </div>
      <p className="field-hint">
        Templates fill empty guidance fields and suggest tools enabled by your
        community. They keep the title, dates, topic, hosts, and session links.
      </p>
      <label>
        Topic
        <input
          maxLength={160}
          value={plan.topic}
          onChange={(e) => edit({ topic: e.target.value })}
        />
      </label>
      <label>
        Who this event is for
        <textarea
          aria-label="Who this event is for"
          maxLength={500}
          rows={2}
          value={plan.audience}
          onChange={(e) => edit({ audience: e.target.value })}
        />
      </label>
      <label>
        Preparation and prerequisites
        <textarea
          aria-label="Preparation and prerequisites"
          maxLength={1000}
          rows={2}
          value={plan.prerequisites}
          onChange={(e) => edit({ prerequisites: e.target.value })}
        />
      </label>
      <label>
        What participants will do
        <textarea
          aria-label="What participants will do"
          maxLength={1000}
          rows={2}
          value={plan.participation}
          onChange={(e) => edit({ participation: e.target.value })}
        />
      </label>
      <div className="field-row">
        <label>
          Host or community
          <input
            maxLength={160}
            value={plan.host}
            onChange={(e) => edit({ host: e.target.value })}
          />
        </label>
        <label>
          Cohosts, one per line
          <textarea
            aria-label="Cohosts, one per line"
            rows={2}
            value={plan.cohosts.join("\n")}
            onChange={(e) => edit({ cohosts: e.target.value.split("\n") })}
            onBlur={() =>
              edit({
                cohosts: plan.cohosts.map((v) => v.trim()).filter(Boolean),
              })
            }
          />
        </label>
      </div>
      <fieldset>
        <legend>Tools for this event</legend>
        {eventToolIds.map((tool) => (
          <label className="check-label" key={tool}>
            <input
              type="checkbox"
              checked={plan.tools.includes(tool)}
              disabled={
                !config.modules.includes(tool) && !plan.tools.includes(tool)
              }
              onChange={(e) =>
                edit({
                  tools: e.target.checked
                    ? [...plan.tools, tool]
                    : plan.tools.filter((t) => t !== tool),
                })
              }
            />
            {
              {
                projects: "Projects and demos",
                readings: "Readings and notes",
                feedback: "Feedback",
              }[tool]
            }
            {!config.modules.includes(tool) && " · Disabled in community setup"}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>Link to related sessions</legend>
        {config.modules.includes("sessions") ? (
          <>
            <p className="field-hint">
              Choose up to 12 preparation, build, demo, or follow-up sessions.
              Each session keeps its own audience and registration.
            </p>
            {events
              .filter((e) => e.id !== event.id)
              .map((e) => (
                <label className="check-label" key={e.id}>
                  <input
                    type="checkbox"
                    checked={plan.relatedEventIds.includes(e.id)}
                    disabled={
                      !plan.relatedEventIds.includes(e.id) &&
                      plan.relatedEventIds.length >= 12
                    }
                    onChange={(change) =>
                      edit({
                        relatedEventIds: change.target.checked
                          ? [...plan.relatedEventIds, e.id]
                          : plan.relatedEventIds.filter((id) => id !== e.id),
                      })
                    }
                  />
                  {e.title}
                  {!e.published ? " · Draft" : ""}
                  {e.visibility === "members" ? " · Members only" : ""}
                </label>
              ))}
            {!events.some((e) => e.id !== event.id) && (
              <p>Create another event first to link sessions.</p>
            )}
            {plan.relatedEventIds.some(
              (id) => !events.some((e) => e.id === id),
            ) && (
              <p>
                Some selected sessions are on another event page. Saving keeps
                those links.
              </p>
            )}
          </>
        ) : (
          <p>Enable Linked sessions in community setup to add links.</p>
        )}
        {plan.relatedEventIds.length > 0 && (
          <button
            type="button"
            className="text-button"
            onClick={() => edit({ relatedEventIds: [] })}
          >
            Clear session links
          </button>
        )}
      </fieldset>
    </fieldset>
  );
}
