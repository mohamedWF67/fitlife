import type { CommonPowerSyncDatabase } from "@powersync/common";
import { and, asc, eq } from "drizzle-orm";
import * as Crypto from "expo-crypto";

import { supabase } from "@/services/supabase";
import { getDrizzle } from "@/database/drizzle";
import { progressPhotos } from "@/database/AppSchema";

const BUCKET = "progress-photos";

export function getPhotosQuery(db: CommonPowerSyncDatabase, userId: string) {
    return getDrizzle(db)
        .select()
        .from(progressPhotos)
        .where(eq(progressPhotos.user_id, userId))
        .orderBy(asc(progressPhotos.taken_at));
}

export async function addPhoto(
    db: CommonPowerSyncDatabase,
    userId: string,
    uri: string
): Promise<void> {
    const id = Crypto.randomUUID();
    const path = `${userId}/${id}.jpg`;

    let bytes: ArrayBuffer;
    try {
        bytes = await fetch(uri).then(res => res.arrayBuffer());
    } catch {
        throw new Error("Couldn't read the photo from the camera.");
    }

    const { error } = await supabase.storage
        .from(BUCKET)
        .upload(path, bytes, { contentType: "image/jpeg" });

    if (error) {
        throw new Error("Couldn't upload the photo. Check your connection and try again.");
    }

    await getDrizzle(db).insert(progressPhotos).values({
        id,
        user_id: userId,
        storage_path: path,
        taken_at: new Date().toISOString(),
    });
}

export async function deletePhoto(
    db: CommonPowerSyncDatabase,
    userId: string,
    id: string,
    storagePath: string
): Promise<void> {
    await getDrizzle(db)
        .delete(progressPhotos)
        .where(and(eq(progressPhotos.id, id), eq(progressPhotos.user_id, userId)));

    const { error } = await supabase.storage.from(BUCKET).remove([storagePath]);
    if (error) {
        console.warn("Photo file not removed from storage:", error.message);
    }
}

export async function getSignedUrls(paths: string[]): Promise<Record<string, string>> {
    if (paths.length === 0) return {};

    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
    if (error) throw error;

    const urls: Record<string, string> = {};
    for (const item of data) {
        if (item.path && item.signedUrl) urls[item.path] = item.signedUrl;
    }
    return urls;
}