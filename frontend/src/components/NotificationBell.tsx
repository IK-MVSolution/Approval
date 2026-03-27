import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { IoNotificationsOutline } from "react-icons/io5";
import { FiChevronRight, FiRefreshCw } from "react-icons/fi";
import { API_BASE_URL } from "../api/http";
import { getRelatedManagerTokens, getStoredImportPartRoleTokens } from "../utils/importPartRoles";

type NotificationItem = {
  id: number;
  title: string;
  message: string;
  createdAt: string;
  isRead: boolean;
  flowKey?: string | null;
  docNumber?: string | null;
};

type NotificationBellProps = {
  userEmail: string;
};

type NavigationTarget = {
  path: string;
  state?: Record<string, unknown>;
};

type BrowserAudioContext = AudioContext & {
  webkitAudioContext?: typeof AudioContext;
};

const FLOW_ROUTE_MAP: Record<string, string> = {
  importpart: "/qa-review",
  materialflow: "/forms/material-withdraw/list",
  prototype: "/forms/new-prototype",
  measurement: "/forms/measurement-request",
};

const DOC_PATTERNS: RegExp[] = [
  /IP-\d{6}-\d{3}/i,
  /MW-\d{8}-\d{3}/i,
  /MR-\d{8}-\d{3}/i,
  /NPF-\d{6}-\d{3}/i,
  /ICR-\d{6}-\d{3}/i,
];

function extractDocNumber(text: unknown): string | null {
  if (typeof text !== "string") return null;
  for (const pattern of DOC_PATTERNS) {
    const match = text.match(pattern);
    if (match?.[0]) {
      return match[0].toUpperCase();
    }
  }
  return null;
}

function parseNotificationMeta(title: string, message: string) {
  const flowMatch = title.match(/\[([^\]]+)\]/);
  const flowKey = flowMatch?.[1] ? flowMatch[1].trim().toLowerCase().replace(/\s+/g, "") : null;
  const docNumber = extractDocNumber(title) || extractDocNumber(message);
  return { flowKey, docNumber };
}

function resolveImportPartPath(roleTokens: string[]): string {
  const tokenSet = new Set(roleTokens);
  if (tokenSet.has("admin")) return "/qa-review";
  if (tokenSet.has("chief")) return "/qa-review?view=chief";
  if (tokenSet.has("manager")) return "/qa-review?view=manager";
  if (getRelatedManagerTokens(roleTokens).length > 0) return "/qa-review?view=related_ack";
  if (tokenSet.has("qa") || tokenSet.has("qa_staff")) return "/qa-review?view=qa_staff";
  if (tokenSet.has("qa_head") || tokenSet.has("qa_section_manager")) return "/qa-review?view=qa_chief";
  if (tokenSet.has("qa_mgr") || tokenSet.has("qa_manager")) return "/qa-review?view=qa_mgr";
  return "/qa-review";
}

function resolveNavigation(note: NotificationItem, roleTokens: string[]): NavigationTarget | null {
  const flowKey = note.flowKey || "";
  if (!flowKey) return null;

  if (flowKey === "icr") {
    const isFollowUp = note.title.toLowerCase().includes("follow-up");
    return {
      path: isFollowUp ? "/forms/internal-change/followups" : "/forms/internal-change/tasks",
      state: note.docNumber ? { highlightDoc: note.docNumber } : undefined,
    };
  }

  if (flowKey === "measurement") {
    return {
      path: note.docNumber
        ? `/forms/measurement-request/form?docNo=${encodeURIComponent(note.docNumber)}`
        : "/forms/measurement-request",
      state: note.docNumber ? { highlightDoc: note.docNumber } : undefined,
    };
  }

  const mappedPath = flowKey === "importpart" ? resolveImportPartPath(roleTokens) : FLOW_ROUTE_MAP[flowKey];
  if (!mappedPath) {
    return null;
  }
  return {
    path: mappedPath,
    state: note.docNumber ? { highlightDoc: note.docNumber } : undefined,
  };
}

export default function NotificationBell({ userEmail }: NotificationBellProps) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const hasFetchedOnceRef = useRef(false);
  const unreadSignatureRef = useRef("");
  const navigate = useNavigate();
  const importPartRoleTokens = useMemo(() => getStoredImportPartRoleTokens(), []);

  const playNotificationChime = useCallback(async () => {
    if (typeof window === "undefined") return;
    const AudioContextCtor =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;

    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new AudioContextCtor();
      }
      const context = audioContextRef.current as BrowserAudioContext;
      if (context.state === "suspended") {
        await context.resume();
      }
      if (context.state !== "running") return;

      const now = context.currentTime;
      const master = context.createGain();
      master.connect(context.destination);
      master.gain.setValueAtTime(0.0001, now);
      master.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
      master.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);

      const primary = context.createOscillator();
      primary.type = "sine";
      primary.frequency.setValueAtTime(880, now);
      primary.frequency.exponentialRampToValueAtTime(1320, now + 0.18);
      primary.connect(master);
      primary.start(now);
      primary.stop(now + 0.22);

      const accent = context.createOscillator();
      accent.type = "triangle";
      accent.frequency.setValueAtTime(660, now + 0.12);
      accent.frequency.exponentialRampToValueAtTime(990, now + 0.36);
      accent.connect(master);
      accent.start(now + 0.12);
      accent.stop(now + 0.42);
    } catch {
      // Browser autoplay policies may block audio until the user interacts with the page.
    }
  }, []);

  const normalizeNotifications = useCallback((raw: unknown[]): NotificationItem[] => {
    return raw.map((item, index) => {
      const record =
        typeof item === "object" && item !== null ? (item as Record<string, unknown>) : {};
      const rawId = record["id"];
      const rawTitle = record["title"];
      const rawMessage = record["message"];
      const rawCreated =
        (record["createdAt"] as string | undefined) ||
        (record["created_at"] as string | undefined) ||
        "";
      const rawIsRead =
        record["isRead"] as boolean | undefined ?? (record["is_read"] as boolean | undefined);

      const title =
        typeof rawTitle === "string" && rawTitle.trim().length > 0 ? rawTitle : "Notification";
      const message = typeof rawMessage === "string" ? rawMessage : "";
      const createdAt =
        typeof rawCreated === "string" && !Number.isNaN(Date.parse(rawCreated))
          ? rawCreated
          : new Date().toISOString();
      const isRead = typeof rawIsRead === "boolean" ? rawIsRead : false;

      const meta = parseNotificationMeta(title, message);

      return {
        id: typeof rawId === "number" ? rawId : index,
        title,
        message,
        createdAt,
        isRead,
        flowKey: meta.flowKey,
        docNumber: meta.docNumber,
      };
    });
  }, []);

  const fetchNotifications = useCallback(async () => {
    if (!userEmail) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `${API_BASE_URL}/notifications?email=${encodeURIComponent(userEmail)}&limit=50`
      );
      const rawText = await response.text();
      if (!response.ok) {
        throw new Error("Unable to load notifications");
      }
      let payload: unknown = null;
      try {
        payload = rawText ? JSON.parse(rawText) : null;
      } catch {
        throw new Error("Unable to load notifications");
      }
      let items: NotificationItem[] = [];
      let unread = 0;
      if (Array.isArray(payload)) {
        items = normalizeNotifications(payload);
        unread = items.filter((item) => !item.isRead).length;
      } else if (payload && typeof payload === "object") {
        const rawItems = Array.isArray(payload.items) ? payload.items : [];
        items = normalizeNotifications(rawItems);
        unread =
          typeof payload.unreadCount === "number"
            ? payload.unreadCount
            : items.filter((item) => !item.isRead).length;
      }
      const unreadSignature = items
        .filter((item) => !item.isRead)
        .map((item) => `${item.id}:${item.createdAt}`)
        .join("|");
      const shouldPlayChime =
        hasFetchedOnceRef.current &&
        unreadSignature.length > 0 &&
        unreadSignature !== unreadSignatureRef.current;

      setNotifications(items);
      setUnreadCount(unread);
      setLastUpdated(new Date());
      unreadSignatureRef.current = unreadSignature;
      hasFetchedOnceRef.current = true;
      if (shouldPlayChime) {
        void playNotificationChime();
      }
    } catch (err) {
      setNotifications([]);
      setUnreadCount(0);
      setLastUpdated(null);
      setError("ไม่สามารถดึงการแจ้งเตือนได้ในขณะนี้");
    } finally {
      setLoading(false);
    }
  }, [normalizeNotifications, userEmail]);

  useEffect(() => {
    void fetchNotifications();
  }, [fetchNotifications]);

  useEffect(() => {
    if (!userEmail) return;
    let interval: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (interval) return;
      interval = window.setInterval(() => { void fetchNotifications(); }, 60000);
    };
    const stop = () => {
      if (interval) { window.clearInterval(interval); interval = null; }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchNotifications();
        start();
      } else {
        stop();
      }
    };
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => { stop(); document.removeEventListener("visibilitychange", onVisibility); };
  }, [fetchNotifications, userEmail]);

  const markAllRead = useCallback(async () => {
    if (!userEmail) return;
    try {
      await fetch(`${API_BASE_URL}/notifications/mark-all-read`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: userEmail }),
      });
      setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore mark read errors silently
    }
  }, [userEmail]);

  useEffect(() => {
    return () => {
      if (audioContextRef.current) {
        void audioContextRef.current.close().catch(() => {});
      }
    };
  }, []);

  const handleToggle = useCallback(() => {
    const next = !open;
    setOpen(next);
    if (!open && next) {
      void markAllRead();
    }
  }, [markAllRead, open]);

  const unreadBadge = useMemo(() => {
    if (unreadCount <= 0) return null;
    return unreadCount > 99 ? "99+" : unreadCount;
  }, [unreadCount]);

  const handleRefresh = useCallback(() => {
    void fetchNotifications();
  }, [fetchNotifications]);

  const handleNotificationNavigate = useCallback(
    (target: NavigationTarget | null) => {
      if (!target) return;
      setOpen(false);
      const options = target.state ? { state: target.state } : undefined;
      navigate(target.path, options);
    },
    [navigate]
  );

  return (
    <div className="notification-bell">
      <button
        type="button"
        aria-label="Notifications"
        className="notification-bell-button"
        onClick={handleToggle}
      >
        <IoNotificationsOutline size={22} />
        {unreadBadge && <span className="notification-bell-badge">{unreadBadge}</span>}
      </button>
      {open && (
        <div className="notification-popover">
          <div className="notification-popover__header">
            <div>
              <p className="notification-popover__title">Notifications</p>
              <p className="notification-popover__subtitle">
                {lastUpdated
                  ? `อัปเดตล่าสุด ${lastUpdated.toLocaleTimeString(undefined, {
                      timeZone: "Asia/Bangkok",
                    })}`
                  : "อัปเดตอัตโนมัติทุก 1 นาที"}
              </p>
            </div>
            <button
              type="button"
              className="notification-popover__refresh"
              onClick={handleRefresh}
              disabled={loading}
              title="Refresh notifications"
            >
              <FiRefreshCw size={16} />
            </button>
          </div>

          <div className="notification-popover__body">
            {loading && <div className="notification-popover__empty">กำลังโหลด...</div>}
            {!loading && error && (
              <div className="notification-popover__empty notification-popover__empty--error">
                {error}
              </div>
            )}
            {!loading && !error && notifications.length === 0 && (
              <div className="notification-popover__empty">ยังไม่มีการแจ้งเตือนในตอนนี้</div>
            )}
            {!loading && !error && notifications.length > 0 && (
              <div className="notification-popover__list">
                {notifications.map((notification) => {
                  const navTarget = resolveNavigation(notification, importPartRoleTokens);
                  const actionable = Boolean(navTarget);
                  return (
                    <button
                      type="button"
                      key={notification.id}
                      className={`notification-item ${
                        notification.isRead ? "notification-item--read" : ""
                      }`}
                      onClick={() => handleNotificationNavigate(navTarget)}
                      disabled={!actionable}
                    >
                      <div className="notification-item__content">
                        <div className="notification-item__title">{notification.title}</div>
                        <div className="notification-item__message">{notification.message}</div>
                        <div className="notification-item__meta">
                          {new Date(notification.createdAt).toLocaleString(undefined, {
                            timeZone: "Asia/Bangkok",
                          })}
                        </div>
                      </div>
                      {actionable && (
                        <div className="notification-item__chevron" aria-hidden="true">
                          <FiChevronRight size={16} />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="notification-popover__footer">
            ระบบจะส่งอีเมลและแจ้งเตือนให้ผู้เกี่ยวข้องตามลำดับขั้นอนุมัติ
          </div>
        </div>
      )}
    </div>
  );
}
