// domain/HydrationRepository.ts
import {HydrationEntry, HydrationLog, Row} from "@/Features/WaterTracker/domain/entities/HydrationLog";

export interface HydrationRepository {
    toEntry(row: Row): Promise<HydrationEntry>;
    getLog(from: Date, to: Date): Promise<HydrationLog>;
    addEntry(amountMl: number): Promise<HydrationEntry>;
    deleteEntry(id: string): Promise<void>;
}