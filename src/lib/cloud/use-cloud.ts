import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { CaseFile, AppState } from "@/lib/app/model";
import { cloudEnabled, emailOf, account, getRealtimeClient, APPWRITE, ID } from "./client";
import {
  fetchCases,
  fetchNotices,
  finishReset,
  resetPassword,
  fetchPolicy,
  fetchProfiles,
  localize,
  setActive,
  upsertCases,
  upsertNotices,
  upsertPolicy,
  createProfileAfterSignup,
  rpcApprove,
  rpcReject,
  rpcReturn,
  rpcStop,
  rpcNewVersion,
} from "./sync";
import { noticesToPush } from "./notices";
import { ownNotices } from "@/lib/app/notice-alerts";
import { forgetSessionIfNeeded, setRemember, keepAlive } from "./remember";
import type { SignupInput } from "@/lib/app/accounts";
import type { Slot } from "@/lib/app/model";

type Notice = AppState["notices"][number];
type Result = { error?: string; info?: string };

export function useCloud(data: AppState, setData: Dispatch<SetStateAction<AppState>>) {
  const [ready, setReady] = useState(!cloudEnabled);
  const [syncError, setSyncError] = useState(false);
  // ورود با رمز موقت: تا تعیین رمز تازه هیچ داده‌ای بارگذاری نمی‌شود
  const [mustChange, setMustChange] = useState(false);
  const tempUsed = useRef("");
  const latest = useRef(data);
  latest.current = data;
  const uid = useRef<string | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const running = useRef(false);
  const dirty = useRef(false);
  const last = useRef({
    cases: new Map<string, string>(),
    notices: new Map<string, string>(),
    policy: "",
    active: new Map<string, boolean>(),
  });

  const resetLocal = useCallback(() => {
    uid.current = null;
    last.current = { cases: new Map(), notices: new Map(), policy: "", active: new Map() };
    setData((d) => ({ ...d, session: null, staff: [], cases: [], notices: [] }));
  }, [setData]);

  const unsubscribe = useCallback(() => {
    if (unsubRef.current) {
      unsubRef.current();
      unsubRef.current = null;
    }
  }, []);

  const subscribe = useCallback(() => {
    unsubscribe();
    if (!cloudEnabled) return;

    const db = APPWRITE.databaseId;
    const channels = [
      `tablesdb.${db}.tables.${APPWRITE.tables.cases}.rows`,
      `tablesdb.${db}.tables.${APPWRITE.tables.notices}.rows`,
      `tablesdb.${db}.tables.${APPWRITE.tables.appSettings}.rows`,
      `tablesdb.${db}.tables.${APPWRITE.tables.profiles}.rows`,
    ];

    const unsub = getRealtimeClient().subscribe(channels, async (event: any) => {
      const events = event.events as string[];
      const payload = event.payload as any;

      // cases
      if (events.some((e) => e.includes(`.${APPWRITE.tables.cases}.`))) {
        if (!payload?.data || payload.updated_by === uid.current) return;
        const parsed = typeof payload.data === "string" ? JSON.parse(payload.data) as CaseFile : payload.data as CaseFile;
        const c = (await localize([{ ...parsed, id: parsed.id || payload.$id }]))[0];
        last.current.cases.set(c.id, JSON.stringify(c));
        setData((d) => ({
          ...d,
          cases: d.cases.some((x) => x.id === c.id)
            ? d.cases.map((x) => (x.id === c.id ? c : x))
            : [c, ...d.cases],
        }));
        return;
      }

      // notices
      if (events.some((e) => e.includes(`.${APPWRITE.tables.notices}.`))) {
        if (!payload?.data || payload.updated_by === uid.current) return;
        const n = (typeof payload.data === "string" ? JSON.parse(payload.data) : payload.data) as Notice;
        last.current.notices.set(n.id, JSON.stringify(n));
        setData((d) => ({
          ...d,
          notices: d.notices.some((x) => x.id === n.id)
            ? d.notices.map((x) => (x.id === n.id ? n : x))
            : [n, ...d.notices],
        }));
        return;
      }

      // policy
      if (events.some((e) => e.includes(`.${APPWRITE.tables.appSettings}.`))) {
        if (payload?.$id !== "policy" || !payload?.data || payload.updated_by === uid.current) return;
        const policy = typeof payload.data === "string" ? JSON.parse(payload.data) : payload.data;
        last.current.policy = JSON.stringify(policy);
        setData((d) => ({ ...d, policy }));
        return;
      }

      // profiles
      if (events.some((e) => e.includes(`.${APPWRITE.tables.profiles}.`))) {
        try {
          const staff = await fetchProfiles();
          last.current.active = new Map(staff.map((s) => [s.id, s.active]));
          const me = staff.find((s) => s.id === uid.current);
          if (!me || !me.active) {
            unsubscribe();
            await account().deleteSession("current");
            resetLocal();
            return;
          }
          setData((d) => ({ ...d, staff }));
        } catch {
          /* retry later */
        }
      }
    });

    unsubRef.current = unsub;
  }, [resetLocal, setData, unsubscribe]);

  const loadAll = useCallback(
    async (id: string): Promise<"ok" | "pending"> => {
      const staff = await fetchProfiles();
      const me = staff.find((s) => s.id === id);
      if (!me || !me.active) return "pending";
      const [cases, notices, policy] = await Promise.all([
        fetchCases(),
        fetchNotices(),
        fetchPolicy(),
      ]);
      last.current = {
        cases: new Map(cases.map((c) => [c.id, JSON.stringify(c)])),
        notices: new Map(notices.map((n) => [n.id, JSON.stringify(n)])),
        // اگر ردیف سیاست هنوز ساخته نشده، مقدار پیش‌فرض «تغییر» حساب نشود
        policy: JSON.stringify(policy ?? latest.current.policy),
        active: new Map(staff.map((s) => [s.id, s.active])),
      };
      uid.current = id;
      setData((d) => ({
        ...d,
        session: id,
        staff,
        cases,
        notices,
        policy: policy ?? d.policy,
      }));
      subscribe();
      return "ok";
    },
    [setData, subscribe],
  );

  // بازیابی نشست قبلی
  useEffect(() => {
    if (!cloudEnabled) return;
    let alive = true;
    (async () => {
      try {
        if (await forgetSessionIfNeeded(() => account().deleteSession("current"))) return;
        const user = await account().get();
        if (!alive) return;
        if (user.labels?.includes("mustchange")) return setMustChange(true);
        if ((await loadAll(user.$id)) === "pending") {
          await account().deleteSession("current");
        }
      } catch {
        /* offline or no session → login page */
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [loadAll, unsubscribe]);

  useEffect(() => keepAlive(), []);

  const changePassword = useCallback(async (password: string, oldPassword: string): Promise<Result> => {
    try {
      await account().updatePassword({ password, oldPassword });
      return {};
    } catch (e: any) {
      return { error: /invalid|credentials|password/i.test(e?.message || "") ? "رمز فعلی درست نیست." : "تغییر رمز انجام نشد." };
    }
  }, []);

  // ارسال تغییرات محلی به سرور
  const pushDiff = useCallback(async () => {
    const id = uid.current;
    if (!id) return;
    const d = latest.current,
      L = last.current;
    const cs = d.cases
      .map((c) => [c, JSON.stringify(c)] as const)
      .filter(([c, j]) => L.cases.get(c.id) !== j);
    if (cs.length) {
      await upsertCases(
        cs.map(([c]) => c),
        id,
      );
      cs.forEach(([c, j]) => L.cases.set(c.id, j));
    }
    // فقط اعلان‌هایی که روی سرور وجود دارند ارسال می‌شوند (سرور ساخت اعلان از کلاینت را نمی‌پذیرد)
    const ns = noticesToPush(d.notices, L.notices);
    if (ns.length) {
      await upsertNotices(
        ns.map(([n]) => n),
        id,
      );
      ns.forEach(([n, j]) => L.notices.set(n.id, j));
    }
    const pj = JSON.stringify(d.policy);
    if (pj !== L.policy) {
      await upsertPolicy(d.policy, id);
      L.policy = pj;
    }
    for (const s of d.staff) {
      if (L.active.has(s.id) && L.active.get(s.id) !== s.active) {
        await setActive(s.id, s.active);
        L.active.set(s.id, s.active);
      }
    }
  }, []);

  const flush = useCallback(async () => {
    if (running.current) {
      dirty.current = true;
      return;
    }
    running.current = true;
    try {
      do {
        dirty.current = false;
        await pushDiff();
      } while (dirty.current);
      setSyncError(false);
    } catch (e) {
      console.error("sync failed", e);
      setSyncError(true);
    } finally {
      running.current = false;
    }
  }, [pushDiff]);

  useEffect(() => {
    if (!cloudEnabled || !uid.current) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 350);
  }, [data, flush]);

  useEffect(() => {
    if (!cloudEnabled) return;
    const on = () => void flush();
    window.addEventListener("online", on);
    return () => window.removeEventListener("online", on);
  }, [flush]);

  // موبایل در پس‌زمینه اتصال زنده را قطع می‌کند؛ هنگام بازگشت، اعلان‌های جاافتاده را بگیر
  useEffect(() => {
    if (!cloudEnabled) return;
    const refresh = async () => {
      const id = uid.current;
      if (!id || document.hidden) return;
      try {
        const remote = await fetchNotices();
        if (uid.current !== id) return;
        setData((d) => {
          const local = new Map(d.notices.map((n) => [n.id, n]));
          const added = remote.filter((n) => !local.has(n.id));
          const readElsewhere = new Set(remote.filter((n) => n.read && local.get(n.id)?.read === false).map((n) => n.id));
          if (!added.length && !readElsewhere.size) return d;
          for (const n of remote) {
            if (!local.has(n.id) || readElsewhere.has(n.id)) last.current.notices.set(n.id, JSON.stringify(n));
          }
          return { ...d, notices: [...added, ...d.notices.map((n) => (readElsewhere.has(n.id) ? { ...n, read: true } : n))] };
        });
      } catch {
        /* بعداً دوباره */
      }
    };
    const on = () => void refresh();
    document.addEventListener("visibilitychange", on);
    window.addEventListener("online", on);
    return () => {
      document.removeEventListener("visibilitychange", on);
      window.removeEventListener("online", on);
    };
  }, [setData]);

  const login = useCallback(
    async (username: string, password: string, remember = true): Promise<Result> => {
      try {
        await account().createEmailPasswordSession(emailOf(username), password);
        const user = await account().get();
        if (user.labels?.includes("mustchange")) {
          tempUsed.current = password;
          setRemember(remember);
          setMustChange(true);
          return {};
        }
        if ((await loadAll(user.$id)) === "pending") {
          await account().deleteSession("current");
          return { error: "حساب شما هنوز توسط مدیر سیستم تأیید نشده است." };
        }
        setRemember(remember);
        return {};
      } catch (e: any) {
        const msg = e?.message || "";
        if (/invalid|credentials|password|user/i.test(msg)) {
          return { error: "نام کاربری یا رمز اشتباه است" };
        }
        return { error: "ارتباط با سرور برقرار نشد" };
      }
    },
    [loadAll],
  );

  const signup = useCallback(
    async (i: SignupInput): Promise<Result> => {
      try {
        setRemember(true);
        const email = emailOf(i.username);
        let user: { $id: string };
        try {
          user = await account().create(ID.unique(), email, i.password, i.name.trim() || i.username.trim());
        } catch (e: any) {
          if (e?.code !== 409) throw e;
          // حسابی که ثبت‌نامش نیمه‌کاره مانده: با همان رمز ادامه می‌دهیم
          await account().createEmailPasswordSession(email, i.password).catch(() => {
            throw e;
          });
          user = await account().get();
          if ((await fetchProfiles()).some((s) => s.id === user.$id)) {
            await account().deleteSession("current");
            throw e;
          }
        }
        // session after create
        try {
          await account().createEmailPasswordSession(email, i.password);
        } catch {
          /* already has session in some versions */
        }
        // create profile document
        await createProfileAfterSignup(
          user.$id,
          i.username,
          i.name,
          i.role,
        );
        if ((await loadAll(user.$id)) === "pending") {
          await account().deleteSession("current");
          return {
            info: "ثبت‌نام انجام شد. پس از تأیید مدیر سیستم می‌توانید وارد شوید.",
          };
        }
        return {};
      } catch (e: any) {
        const msg = e?.message || "";
        await account().deleteSession("current").catch(() => {});
        if (/function.*not.*found/i.test(msg)) {
          return { error: "ثبت‌نام کامل نشد: تابع سرور kimia-api منتشر نشده است. مدیر سیستم باید appwrite:setup را اجرا کند." };
        }
        if (/already|exists|registered|unique/i.test(msg)) {
          return { error: "این نام کاربری قبلاً ثبت شده است." };
        }
        return { error: "ثبت‌نام انجام نشد: " + msg };
      }
    },
    [loadAll],
  );

  const logout = useCallback(async () => {
    unsubscribe();
    uid.current = null;
    try {
      await account().deleteSession("current");
    } catch {
      /* ignore */
    }
    resetLocal();
    tempUsed.current = "";
    setMustChange(false);
  }, [resetLocal, unsubscribe]);

  const setNewPassword = useCallback(
    async (password: string): Promise<Result> => {
      if (password === tempUsed.current) return { error: "رمز تازه باید با رمز موقت فرق داشته باشد." };
      let email: string;
      try {
        email = (await account().get()).email;
        await finishReset(password);
      } catch (e: any) {
        return { error: e?.message || "تغییر رمز انجام نشد." };
      }
      tempUsed.current = "";
      try {
        await account().deleteSession("current").catch(() => {});
        await account().createEmailPasswordSession(email, password);
        await loadAll((await account().get()).$id);
      } catch {
        /* رمز عوض شده است؛ کاربر از صفحه‌ی ورود وارد می‌شود */
      }
      setMustChange(false);
      return {};
    },
    [loadAll],
  );

  const adminResetPassword = useCallback(async (id: string): Promise<{ password?: string; error?: string }> => {
    try {
      return await resetPassword(id);
    } catch (e: any) {
      return { error: e?.message || "بازنشانی رمز انجام نشد." };
    }
  }, []);

  const applyRpc = useCallback(
    (c: CaseFile, notice?: Notice) => {
      last.current.cases.set(c.id, JSON.stringify(c));
      if (notice?.id) {
        last.current.notices.set(notice.id, JSON.stringify(notice));
        ownNotices.add(notice.id);
      }
      setData((d) => {
        const cases = d.cases.map((x) => (x.id === c.id ? c : x));
        const notices = notice?.id
          ? d.notices.some((x) => x.id === notice.id)
            ? d.notices.map((x) => (x.id === notice.id ? notice : x))
            : [notice, ...d.notices]
          : d.notices;
        return { ...d, cases, notices };
      });
    },
    [setData],
  );

  const secureApprove = useCallback(
    async (
      caseId: string,
      method: "stamp" | "sign",
      dataUrl?: string,
      pos?: import("../app/placement").Pos,
    ): Promise<{ error?: string }> => {
      if (!cloudEnabled) return { error: "اتصال ابری فعال نیست" };
      try {
        const r = await rpcApprove(caseId, method, dataUrl, pos);
        applyRpc(r.case, r.notice);
        return {};
      } catch (e) {
        return { error: e instanceof Error ? e.message : "تأیید انجام نشد" };
      }
    },
    [applyRpc],
  );

  const secureReject = useCallback(
    async (caseId: string, reason: string): Promise<{ error?: string }> => {
      if (!cloudEnabled) return { error: "اتصال ابری فعال نیست" };
      try {
        const r = await rpcReject(caseId, reason);
        applyRpc(r.case, r.notice);
        return {};
      } catch (e) {
        return { error: e instanceof Error ? e.message : "رد انجام نشد" };
      }
    },
    [applyRpc],
  );

  const secureReturn = useCallback(
    async (caseId: string, to: Slot, reason: string): Promise<{ error?: string }> => {
      if (!cloudEnabled) return { error: "اتصال ابری فعال نیست" };
      try {
        const r = await rpcReturn(caseId, to, reason);
        applyRpc(r.case, r.notice);
        return {};
      } catch (e) {
        return { error: e instanceof Error ? e.message : "برگشت انجام نشد" };
      }
    },
    [applyRpc],
  );

  const secureStop = useCallback(
    async (caseId: string, reason: string): Promise<{ error?: string }> => {
      if (!cloudEnabled) return { error: "اتصال ابری فعال نیست" };
      try {
        const r = await rpcStop(caseId, reason);
        applyRpc(r.case, r.notice);
        return {};
      } catch (e) {
        return { error: e instanceof Error ? e.message : "توقف انجام نشد" };
      }
    },
    [applyRpc],
  );

  const secureNewVersion = useCallback(
    async (caseId: string, name: string, url: string): Promise<{ error?: string }> => {
      if (!cloudEnabled) return { error: "اتصال ابری فعال نیست" };
      try {
        const r = await rpcNewVersion(caseId, name, url);
        applyRpc(r.case, r.notice);
        return {};
      } catch (e) {
        return { error: e instanceof Error ? e.message : "نسخه جدید ثبت نشد" };
      }
    },
    [applyRpc],
  );

  return {
    ready,
    syncError,
    cloudEnabled,
    login,
    signup,
    logout,
    changePassword,
    mustChange,
    setNewPassword,
    adminResetPassword,
    secureApprove,
    secureReject,
    secureReturn,
    secureStop,
    secureNewVersion,
    flush,
  };
}
