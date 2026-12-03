import {useEffect, useMemo, useState} from 'react';
import * as ImagePicker from 'expo-image-picker';
import type { ProgressPhoto, ProgressPhotoDay } from '../../domain/entities/ProgressPhoto';
import { dateKey } from '../../domain/workoutUtils';
import {
  addPhoto,
  deletePhoto,
  getPhotosQuery,
  getSignedUrls
} from "@/Features/Workouts/data/repo/LocalProgressPhotoRepo";
import {toCompilableQuery} from "@powersync/drizzle-driver";
import {usePowerSync, useQuery} from "@powersync/react";
import {useAuth} from "@/Features/Auth/Presentation/modals/AuthProvider";

export type CarouselPhoto = ProgressPhoto & { date: string };

export const useProgressPhotos = () => {
  const db = usePowerSync();
  const { session } = useAuth();
  const userId = session!.user.id;   // only used on the photos screen, which needs sign-in

  const [error, setError] = useState('');
  const [urls, setUrls] = useState<Record<string, string>>({});

  // Live list of photo rows from the local PowerSync database
  const rowsQuery = useQuery(toCompilableQuery(getPhotosQuery(db, userId)));
  const rows = rowsQuery.data;

  // Fetch signed links whenever the set of photos changes
  const pathsKey = rows.map(row => row.storage_path).join('|');

  // One flat, date-ordered list for the carousel; days can hold several photos.
  useEffect(() => {
    let cancelled = false;
    const paths = pathsKey ? pathsKey.split('|') : [];

    getSignedUrls(paths)
        .then(map => { if (!cancelled) setUrls(map); })
        .catch(() => { if (!cancelled) setError("Couldn't load your photos. Check your connection."); });

    return () => { cancelled = true; };
  }, [pathsKey]);

  const photos = useMemo<CarouselPhoto[]>(
      () => rows
          .filter(row => urls[row.storage_path])
          .map(row => {
            const d = new Date(row.taken_at);
            return {
              id: row.id,
              date: dateKey(d),
              time: d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0'),
              source: { uri: urls[row.storage_path] },
            };
          }),
      [rows, urls]
  );

  const days = useMemo<ProgressPhotoDay[]>(() => {
    const byDate = new Map<string, ProgressPhoto[]>();
    for (const { date, ...photo } of photos) {
      byDate.set(date, [...(byDate.get(date) ?? []), photo]);
    }
    return [...byDate].map(([date, dayPhotos]) => ({ date, photos: dayPhotos }));
  }, [photos]);

  const removePhoto = async (id: string) => {
    const row = rows.find(r => r.id === id);
    if (!row) return;
    try {
      await deletePhoto(db, userId, row.id, row.storage_path);
      setError('');
    } catch (e: any) {
      setError(e.message ?? "Couldn't delete that photo.");
    }
  };

  const takePhoto = async () => {
    setError('');
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) { setError('Allow camera access to take a progress photo.'); return false; }

    const result = await ImagePicker.launchCameraAsync({ mediaTypes: 'images', quality: 0.7 });
    if (result.canceled) return false;

    try {
      await addPhoto(db, userId, result.assets[0].uri);
      return true;
    } catch (e: any) {
      setError(e.message ?? "Couldn't save the photo.");
      return false;
    }
  };

  return { days, photos, error, loading: rowsQuery.isLoading, removePhoto, takePhoto };
};
