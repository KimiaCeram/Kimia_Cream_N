import { Client, TablesDB, Storage, Users, ID, Query } from "node-appwrite";

export { ID, Query };
export const APPWRITE = {
  databaseId: process.env.DATABASE_ID || "6b283d7b00357f7f70d8",
  tables: { profiles: "profiles", cases: "6b295a5a001cb806678b", notices: "6b295ae60020c4f95053", appSettings: "6b295b5700261339ba19" },
  bucketId: "case-files",
};
export const cloudEnabled = true;

let client = new Client();
let caller = "";
export function init(userId: string, key: string) {
  caller = userId;
  client = new Client().setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT!).setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID!).setKey(key);
}
export const tablesDB = () => new TablesDB(client);
export const users = () => new Users(client);
export const account = () => ({ get: async () => ({ $id: caller }) });
export const storage = () => {
  const s = new Storage(client);
  return {
    getFile: (fileId: string) => s.getFile({ bucketId: APPWRITE.bucketId, fileId }),
    createFile: (bucketId: string, fileId: string, file: File) => s.createFile({ bucketId, fileId, file }),
    getFileView: (bucketId: string, fileId: string): string => {
      const endpoint = (process.env.APPWRITE_FUNCTION_API_ENDPOINT || "").replace(/\/$/, "");
      const project = process.env.APPWRITE_FUNCTION_PROJECT_ID || "";
      return `${endpoint}/storage/buckets/${bucketId}/files/${fileId}/view?project=${project}`;
    },
  };
};
