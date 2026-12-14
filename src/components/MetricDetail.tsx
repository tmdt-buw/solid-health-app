import React, { useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { TimePoint } from "../utils/loadFitDataFromPod";
import { MetricKey } from "../utils/metricFiles";
import { useI18n } from "../i18n";
import "./metric-detail.css";

type Metric = "steps" | "calories" | "sleep" | "heartRate" | "weight";

type Props = {
  dataMap: Record<Metric, TimePoint[]>;
  onDeleteMetric?: (metric: MetricKey) => Promise<void> | void;
  onDisconnectGoogle?: () => Promise<void> | void;
};

const keyDay = (date: Date) => date.toLocaleDateString("sv-SE");
const keyWeek = (date: Date) => {
  const dt = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(dt.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((dt.getTime() - firstThursday.getTime()) / 86400000 - 3) / 7);
  return `${dt.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
};
const keyMonth = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

export default function MetricDetail({ dataMap, onDeleteMetric, onDisconnectGoogle }: Props) {
  const params = useParams<{ metric: string }>();
  const navigate = useNavigate();
  const { t } = useI18n();
  const [mode, setMode] = useState<"day" | "week" | "month">("day");

  const metric: Metric = useMemo(() => {
    const raw = (params.metric ?? "steps") as string;
    const list: Metric[] = ["steps", "calories", "sleep", "heartRate", "weight"];
    return list.includes(raw as Metric) ? (raw as Metric) : "steps";
  }, [params.metric]);

  const titleMap: Record<Metric, { title: string; unit: string }> = {
    steps: { title: "Steps", unit: "" },
    calories: { title: "Calories", unit: "kcal" },
    sleep: { title: "Sleep", unit: "h" },
    heartRate: { title: "Heart rate", unit: "bpm" },
    weight: { title: "Weight", unit: "kg" },
  };

  const raw: TimePoint[] = useMemo(() => dataMap[metric] ?? [], [dataMap, metric]);

  const data90: TimePoint[] = useMemo(() => {
    const limit = Date.now() - 90 * 24 * 3600 * 1000;
    return raw.filter((point) => new Date(point.timestamp).getTime() >= limit);
  }, [raw]);

  const agg = useMemo(() => {
    const byKey = new Map<string, number[]>();
    for (const point of data90) {
      const date = new Date(point.timestamp);
      const key = mode === "day" ? keyDay(date) : mode === "week" ? keyWeek(date) : keyMonth(date);
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key)!.push(point.value);
    }

    const reduceToValue = (values: number[]) => {
      if (metric === "steps" || metric === "calories" || metric === "sleep") {
        return values.reduce((a, b) => a + b, 0);
      }
      const avg = values.reduce((a, b) => a + b, 0) / values.length;
      return Math.round(avg * 100) / 100;
    };

    return Array.from(byKey.entries())
      .map(([label, values], idx) => ({
        id: `${label}-${idx}`,
        label,
        value: reduceToValue(values),
      }))
      .sort((a, b) => (a.label < b.label ? -1 : 1));
  }, [data90, mode, metric]);

  const { title, unit } = titleMap[metric];
  const isBar = metric === "steps";
  const isArea = metric === "heartRate";
  const color =
    metric === "steps"
      ? "#60a5fa"
      : metric === "calories"
        ? "#f59e0b"
        : metric === "sleep"
          ? "#a855f7"
          : "#ef4444";

  const dialog = React.useRef<HTMLDialogElement>(null);
  const titleId = React.useId();
  const descriptionId = React.useId();
  const [action, setAction] = useState<"delete" | "disconnect" | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // A browser history change must not carry a confirmation to another metric.
  React.useLayoutEffect(() => {
    setAction(null);
    setFailed(false);
  }, [metric]);

  React.useLayoutEffect(() => {
    const node = dialog.current;
    if (!node || !action) return;
    node.showModal();
    // Closing before unmount returns focus to the button that opened the dialog.
    return () => node.close();
  }, [action]);

  const confirm = async () => {
    const node = dialog.current;
    if (!node?.open || busy || !action) return;
    setBusy(true);
    setFailed(false);
    try {
      if (action === "delete") await onDeleteMetric?.(metric as MetricKey);
      else await onDisconnectGoogle?.();
      if (node.isConnected) {
        setAction(null);
        navigate(-1);
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const dismiss = () => {
    if (busy) return;
    setAction(null);
    setFailed(false);
  };
  const actionLabel = t(action === "delete" ? "Delete data" : "Disconnect Google");

  return (
    <div className="mdetail">
      <div className="mdetail-header">
        <button className="mdetail-back" aria-label="Back" onClick={() => navigate(-1)}>&larr;</button>
        <div>
          <div className="mdetail-title">{title}</div>
          <div className="mdetail-sub">Last 90 days</div>
        </div>

        <div className="mdetail-actions">
          <button className="btn ghost" disabled={!onDisconnectGoogle} onClick={() => setAction("disconnect")}>Disconnect Google</button>
          <button className="btn danger" disabled={!onDeleteMetric} onClick={() => setAction("delete")}>Delete data</button>
        </div>
      </div>

      {action && (
        <dialog
          ref={dialog}
          className="mdetail-confirm"
          translate="no"
          aria-labelledby={titleId}
          aria-describedby={descriptionId}
          aria-busy={busy}
          onCancel={(event) => { event.preventDefault(); dismiss(); }}
        >
          <h2 id={titleId}>{actionLabel}</h2>
          <p id={descriptionId}>
            {action === "delete"
              ? <><strong>{t(title)}</strong><br />{t("Delete all stored data for this metric from your Pod?")}</>
              : t("Disconnect Google Fit? New data will no longer be synchronized.")}
          </p>
          {failed && <p role="alert">{t("The action failed. Please try again.")}</p>}
          <div className="mdetail-actions">
            <button type="button" className="btn ghost" disabled={busy} onClick={dismiss}>{t("Cancel")}</button>
            <button type="button" className="btn danger" disabled={busy} onClick={confirm}>
              {busy ? t("Loading...") : actionLabel}
            </button>
          </div>
        </dialog>
      )}

      <div className="mdetail-tabs">
        <button aria-pressed={mode === "day"} className={mode === "day" ? "active" : ""} onClick={() => setMode("day")}>Day</button>
        <button aria-pressed={mode === "week"} className={mode === "week" ? "active" : ""} onClick={() => setMode("week")}>Week</button>
        <button aria-pressed={mode === "month"} className={mode === "month" ? "active" : ""} onClick={() => setMode("month")}>Month</button>
      </div>

      <div className="mdetail-chart">
        <ResponsiveContainer width="100%" height={280}>
          {isBar ? (
            <BarChart data={agg}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" minTickGap={24} />
              <YAxis />
              <Tooltip formatter={(value: any) => [`${value} ${unit}`.trim(), title]} />
              <Bar
                dataKey="value"
                fill={color}
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          ) : isArea ? (
            <AreaChart data={agg}>
              <defs>
                <linearGradient id="gradHR" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ef4444" stopOpacity={0.6} />
                  <stop offset="100%" stopColor="#ef4444" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" minTickGap={24} />
              <YAxis />
              <Tooltip formatter={(value: any) => [`${value} ${unit}`, title]} />
              <Area
                type="monotone"
                dataKey="value"
                stroke="#ef4444"
                strokeWidth={2}
                fill="url(#gradHR)"
                dot={{ r: 3 }}
                isAnimationActive={false}
              />
            </AreaChart>
          ) : (
            <LineChart data={agg}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" minTickGap={24} />
              <YAxis />
              <Tooltip formatter={(value: any) => [`${value} ${unit}`, title]} />
              <Line
                type="monotone"
                dataKey="value"
                stroke={color}
                dot={{ r: 3 }}
                isAnimationActive={false}
              />
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
