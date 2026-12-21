import { Client, Account, TablesDB, Storage, Functions, ID, Query, Permission, Role } from "appwrite";

const endpoint = (import.meta.env.VITE_APPWRITE_ENDPOINT as string | undefined) || "https://fra.cloud.appwrite.io/v1";
const projectId = (import.meta.env.VITE_APPWRITE_PROJECT_ID as string | undefined) || "6b283ad1000dc0b1b1e2";
const databaseId = (import.meta.env.VITE_APPWRITE_DATABASE_ID as string | undefined) || "6b283d7b00357f7f70d8";

/** اتصال Appwrite با مقادیر پروژه؛ مقادیر عمومی و قابل override در زمان build هستند. */
export const cloudEnabled = Boolean(endpoint && projectId);

export const APPWRITE = {
  endpoint: endpoint || "",
  projectId: projectId || "",
  databaseId,
  tables: {
    profiles: "profiles",
    cases: "6b295a5a001cb806678b",
    notices: "6b295ae60020c4f95053",
    appSettings: "6b295b5700261339ba19",
  },
  bucketId: "case-files",
} as const;

let _client: Client | null = null;
let _account: Account | null = null;
let _tablesDB: TablesDB | null = null;
let _storage: Storage | null = null;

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

export const tablesDB = (): TablesDB => {
  if (!_tablesDB) _tablesDB = new TablesDB(getClient());
  return _tablesDB;
};

export const storage = (): Storage => {
  if (!_storage) _storage = new Storage(getClient());
  return _storage;
};

export const functions = (): Functions => new Functions(getClient());

/** Returns the shared client for realtime.subscribe(channels, callback) */
export const getRealtimeClient = (): Client => getClient();

export { ID, Query, Permission, Role };

/** Appwrite ایمیل می‌خواهد؛ نام کاربری را به ایمیل داخلی تبدیل می‌کنیم. */
export const emailOf = (username: string) => `${username.trim().toLowerCase()}@kimiaceram.app`;
