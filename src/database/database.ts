import { PowerSyncDatabase } from "@powersync/react-native";
import { SQLJSOpenFactory } from "@powersync/adapter-sql-js";
import type { CommonPowerSyncDatabase } from "@powersync/common";
import { isRunningInExpoGo } from "expo";

import { AppSchema } from "./AppSchema";

export function createDatabase(
    userId: string
): CommonPowerSyncDatabase {

  const dbFilename = `fitlife-${userId}.db`;

  if (isRunningInExpoGo()) {
    console.log("Using SQL.js");

    return new PowerSyncDatabase({
      schema: AppSchema,
      factory: new SQLJSOpenFactory({
        dbFilename,
      }),
    });
  }

  console.log("Using OP-SQLite");

  return new PowerSyncDatabase({
    schema: AppSchema,
    database: {
      dbFilename,
    },
  });
}