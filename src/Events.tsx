import { useResource, type Device, type LogEntry } from "./api";
import {
  Activity,
  History,
  Plus,
  Download,
  Unplug,
  Trash2,
} from "lucide-react";
import { useState } from "react";
const events = {
  removed: ["Removed from dashboard", Trash2],
  created: ["Simulator created", Plus],
  imported: ["Imported from Prometheus", Download],
  offline: ["Heartbeat lost", Unplug],
  recovered: ["Heartbeat restored", Activity],
} as const;
export default function Events({ device: d }: { device: Device }) {
  const feed = useResource<LogEntry[]>(
    "devices/" + d.id + "/events",
    20000,
    d.status,
  );
  const [all, expand] = useState(false);
  return (
    <section className="events">
      <div className="line">
        <h2>
          <History />
          Device activity
        </h2>
        {(feed.data?.length ?? 0) > 3 && (
          <button className="smallButton" onClick={() => expand(!all)}>
            {all ? "Show less" : "View all"}
          </button>
        )}
      </div>
      {feed.error && <p role="alert">{feed.error}</p>}
      {feed.data?.slice(0, all ? 50 : 3).map(({ kind, at }, i) => {
        const [title, Icon] = events[kind];
        return (
          <div className="event" key={at + "-" + i}>
            <span className={"eventIcon " + kind}>
              <Icon />
            </span>
            <strong>
              {d.source === "target" && kind === "offline"
                ? "Scrape failed"
                : d.source === "target" && kind === "recovered"
                  ? "Scrape restored"
                  : title}
            </strong>
            <time dateTime={new Date(at).toISOString()}>
              {new Date(at).toLocaleString("en-GB", {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              })}
            </time>
          </div>
        );
      })}
    </section>
  );
}
