import { useEffect, useState } from "react";
import type { Platform } from "./platform/contracts.ts";
import type { CommunityConfig } from "../../../shared/community.ts";
import type { ProfileInput } from "../../../shared/features.ts";
import {
  MAX_SNAPSHOT_BYTES,
  PORTABLE_FORMAT,
  mergeSnapshot,
  parseSnapshot,
  portableFields,
  selectSnapshot,
  validateSnapshot,
  type PortableField,
  type ProfileSnapshot,
  type ProfileImportRequest,
  type ProfileImportReceipt,
} from "../../../shared/portable.ts";
const labels: Record<PortableField, string> = {
  displayName: "Display name",
  bio: "Biography",
  website: "Website",
  github: "GitHub link",
};
function download(snapshot: ProfileSnapshot) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(snapshot, null, 2) + "\n"], {
      type: "application/json",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `member-profile-${snapshot.snapshotId}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function PortableProfiles({
  platform,
  config,
  profile,
  disabled,
  onImported,
  onBusyChange,
  unsavedChanges,
}: {
  platform: Platform;
  config: CommunityConfig;
  profile: ProfileInput | null;
  disabled: boolean;
  onImported: () => Promise<void>;
  onBusyChange: (busy: boolean) => void;
  unsavedChanges: boolean;
}) {
  const [exportFields, setExportFields] = useState<PortableField[]>([]),
    [exportQuestions, setExportQuestions] = useState<string[]>([]),
    [exported, setExported] = useState<ProfileSnapshot | null>(null),
    [json, setJson] = useState(""),
    [snapshot, setSnapshot] = useState<ProfileSnapshot | null>(null),
    [importFields, setImportFields] = useState<PortableField[]>([]),
    [importQuestions, setImportQuestions] = useState<string[]>([]),
    [review, setReview] = useState<ProfileImportRequest | null>(null),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [history, setHistory] = useState<ProfileImportReceipt[]>([]);
  useEffect(() => {
    let active = true;
    platform
      .profileImports()
      .then((rows) => active && setHistory(rows))
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [platform]);
  useEffect(() => {
    setExported(null);
    setReview(null);
    setConfirmed(false);
  }, [profile]);
  const blocked = disabled || busy;
  function changeJson(value: string) {
    setJson(value);
    setSnapshot(null);
    setReview(null);
    setConfirmed(false);
    setImportFields([]);
    setImportQuestions([]);
    setError("");
    setNotice("");
  }
  function attempt(fn: () => void) {
    setError("");
    setNotice("");
    try {
      fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Snapshot could not be read.");
    }
  }
  function chooseImport(field: PortableField, checked: boolean) {
    setImportFields(
      checked
        ? [...importFields, field]
        : importFields.filter((f) => f !== field),
    );
    setReview(null);
    setConfirmed(false);
  }
  async function apply() {
    if (!review || !confirmed) return;
    setBusy(true);
    onBusyChange(true);
    setError("");
    setNotice("");
    try {
      await platform.importProfile(review);
      await onImported();
      setHistory(await platform.profileImports());
      setReview(null);
      setConfirmed(false);
      setNotice(
        "Selected fields imported into your private draft. Review and save your publication choices separately.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed.");
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }
  return (
    <section
      className="tool-panel portable-panel"
      aria-label="Portable member profile"
    >
      <h2>Take your profile with you</h2>
      <p>
        Each community runs its own site and keeps its own copy. This optional
        exchange uses a file. There is no shared account service or automatic
        sync.
      </p>
      {unsavedChanges && (
        <p className="principle-note">
          Save your profile changes before exporting or applying an import.
        </p>
      )}
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="alert notice">
          {notice}
        </p>
      )}
      <details>
        <summary>Export selected profile fields</summary>
        <p>
          Start with the saved profile below. Nothing is selected by default.
          Private answers leave this community only if you select them.
        </p>
        {profile ? (
          <>
            <fieldset disabled={blocked}>
              <legend>Choose fields to export</legend>
              {portableFields.map((field) => (
                <label className="check-label" key={field}>
                  <input
                    type="checkbox"
                    checked={exportFields.includes(field)}
                    onChange={(e) => {
                      setExportFields(
                        e.target.checked
                          ? [...exportFields, field]
                          : exportFields.filter((f) => f !== field),
                      );
                      setExported(null);
                    }}
                  />
                  Export {labels[field]}
                  <span className="snapshot-value">
                    {profile[field] || "(empty)"}
                  </span>
                </label>
              ))}
              {profile.answers.map((a) => (
                <label className="check-label" key={a.question}>
                  <input
                    type="checkbox"
                    checked={exportQuestions.includes(a.question)}
                    onChange={(e) => {
                      setExportQuestions(
                        e.target.checked
                          ? [...exportQuestions, a.question]
                          : exportQuestions.filter((q) => q !== a.question),
                      );
                      setExported(null);
                    }}
                  />
                  Export private answer: {a.question}
                  <span className="snapshot-value">{a.value || "(empty)"}</span>
                </label>
              ))}
            </fieldset>
            <button
              className="button secondary"
              disabled={blocked}
              onClick={() =>
                attempt(() => {
                  const source = {
                    type: "community-platform" as const,
                    name: config.name,
                    ...(location.protocol === "https:"
                      ? { url: location.origin }
                      : {}),
                  };
                  const all: ProfileSnapshot = {
                    format: PORTABLE_FORMAT,
                    version: 1,
                    snapshotId: crypto.randomUUID(),
                    exportedAt: new Date().toISOString(),
                    source,
                    profile: {
                      displayName: profile.displayName,
                      bio: profile.bio,
                      website: profile.website,
                      github: profile.github,
                      ...(profile.answers.length
                        ? { answers: profile.answers }
                        : {}),
                    },
                  };
                  setExported(
                    selectSnapshot(all, exportFields, exportQuestions),
                  );
                })
              }
            >
              Preview export
            </button>
            {exported && (
              <div className="import-preview">
                <h3>Review the exact export file</h3>
                <pre className="snapshot-json">
                  {JSON.stringify(exported, null, 2)}
                </pre>
                <button
                  className="button"
                  disabled={blocked}
                  onClick={() =>
                    attempt(() => download(validateSnapshot(exported)))
                  }
                >
                  Download selected profile
                </button>
              </div>
            )}
          </>
        ) : (
          <p>Save a profile first to export it.</p>
        )}
      </details>
      <details>
        <summary>Import a community, AISEA, or Malaysian.AI snapshot</summary>
        <p>
          Use a version 1 export from the source site's profile settings. The
          source site must have the export update installed. This file does not
          prove source account ownership.
        </p>
        <div className="fields">
          <label>
            Profile snapshot file
            <input
              type="file"
              accept=".json,application/json"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                changeJson("");
                if (file) {
                  if (file.size > MAX_SNAPSHOT_BYTES) {
                    setError("Snapshot exceeds 32 KB.");
                    return;
                  }
                  void file
                    .text()
                    .then(changeJson)
                    .catch(() => setError("Could not read the snapshot file."));
                }
              }}
            />
          </label>
          <label>
            Snapshot JSON
            <textarea
              aria-label="Snapshot JSON"
              rows={6}
              value={json}
              maxLength={MAX_SNAPSHOT_BYTES}
              disabled={busy}
              onChange={(e) => changeJson(e.target.value)}
            />
          </label>
          <button
            className="button secondary"
            disabled={busy || !json}
            onClick={() =>
              attempt(() => {
                setSnapshot(parseSnapshot(json));
                setImportFields([]);
                setImportQuestions([]);
                setReview(null);
                setConfirmed(false);
              })
            }
          >
            Read snapshot
          </button>
        </div>
        {snapshot && (
          <>
            <h3>Choose fields from {snapshot.source.name}</h3>
            <p>
              Declared source: {snapshot.source.type}. Exported{" "}
              {snapshot.exportedAt}. Source and contents are unverified.
            </p>
            <fieldset disabled={blocked}>
              <legend>Choose fields to import</legend>
              {portableFields
                .filter((field) => Object.hasOwn(snapshot.profile, field))
                .map((field) => (
                  <label className="check-label" key={field}>
                    <input
                      type="checkbox"
                      checked={importFields.includes(field)}
                      onChange={(e) => chooseImport(field, e.target.checked)}
                    />
                    Import {labels[field]}
                    <span className="snapshot-value">
                      Current: {profile?.[field] || "(empty)"}
                      <br />
                      Incoming: {snapshot.profile[field] || "(empty)"}
                    </span>
                  </label>
                ))}
              {snapshot.profile.answers?.map((a) => (
                <label className="check-label" key={a.question}>
                  <input
                    type="checkbox"
                    checked={importQuestions.includes(a.question)}
                    onChange={(e) => {
                      setImportQuestions(
                        e.target.checked
                          ? [...importQuestions, a.question]
                          : importQuestions.filter((q) => q !== a.question),
                      );
                      setReview(null);
                      setConfirmed(false);
                    }}
                  />
                  Import answer: {a.question}
                  <span className="snapshot-value">
                    Current:{" "}
                    {profile?.answers.find((old) => old.question === a.question)
                      ?.value || "(empty)"}
                    <br />
                    Incoming: {a.value || "(empty)"}
                  </span>
                </label>
              ))}
            </fieldset>
            <p>
              Selected fields replace matching fields in your saved profile.
              Other fields stay. Selected answers match by their question text.
              Importing makes the whole profile private until you publish it
              again. It adds no membership, role, or attendance approval.
            </p>
            <button
              className="button secondary"
              disabled={blocked}
              onClick={() =>
                attempt(() => {
                  const selected = selectSnapshot(
                    snapshot,
                    importFields,
                    importQuestions,
                  );
                  mergeSnapshot(profile, selected, profile?.revision ?? 0);
                  setReview({
                    requestId: crypto.randomUUID(),
                    snapshot: selected,
                    revision: profile?.revision ?? 0,
                  });
                  setConfirmed(false);
                })
              }
            >
              Review selected import
            </button>
          </>
        )}
        {review && (
          <div className="import-preview">
            <h3>Review what this community will receive</h3>
            <pre className="snapshot-json">
              {JSON.stringify(review.snapshot, null, 2)}
            </pre>
            <label className="check-label">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={blocked}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              I have reviewed these fields and want to save a private copy.
            </label>
            <button
              className="button"
              disabled={blocked || !confirmed}
              onClick={() => void apply()}
            >
              Import selected fields
            </button>
          </div>
        )}
      </details>
      {history.length > 0 && (
        <details>
          <summary>Your recent snapshot imports</summary>
          <p>
            These are member-provided source labels. They are not verified
            credentials.
          </p>
          <ul>
            {history.map((r) => (
              <li key={r.requestId}>
                {r.source.name} · {r.importedAt} · {r.fields.join(", ")}
                {r.answerQuestions.length > 0
                  ? ` · Questions: ${r.answerQuestions.join("; ")}`
                  : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
