import { Client, Account, Databases, Storage, ID, Query, Permission, Role } from "appwrite";

const endpoint = import.meta.env.VITE_APPWRITE_ENDPOINT as string | undefined;
const projectId = import.meta.env.VITE_APPWRITE_PROJECT_ID as string | undefined;
const databaseId = (import.meta.env.VITE_APPWRITE_DATABASE_ID as string | undefined) || "kimia_main";

/** اگر Endpoint و Project ID هنگام بیلد تنظیم شده باشد، حالت آنلاین فعال است. */
export const cloudEnabled = Boolean(endpoint && projectId);

export const APPWRITE = {
  endpoint: endpoint || "",
  projectId: projectId || "",
  databaseId,
  collections: {
    profiles: "profiles",
    cases: "cases",
    notices: "notices",
    appSettings: "app_settings",
  },
  bucketId: "case-files",
} as const;

let _client: Client | null = null;
let _account: Account | null = null;
let _databases: Databases | null = null;
let _storage: Storage | null = null;
let _realtimeClient: Client | null = null;

function getClient(): Client {
  if (!_client) {
    if (!cloudEnabled) throw new Error("Appwrite is not configured");
    _client = new Client().setEndpoint(endpoint!).setProject(projectId!);
  }
  return _client;
}

export const account = (): Account => {
  if (!_account) _account = new Account(getClient());
  return _account;
};

export const databases = (): Databases => {
  if (!_databases) _databases = new Databases(getClient());
  return _databases;
};

export const storage = (): Storage => {
  if (!_storage) _storage = new Storage(getClient());
  return _storage;
};

/** Returns the shared client for realtime.subscribe(channels, callback) */
export const getRealtimeClient = (): Client => getClient();

export { ID, Query, Permission, Role };

/** Appwrite ایمیل می‌خواهد؛ نام کاربری را به ایمیل داخلی تبدیل می‌کنیم. */
export const emailOf = (username: string) => `${username.trim().toLowerCase()}@kimiaceram.app`;
