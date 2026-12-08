import * as Notifications from "expo-notifications";
import {useDeprecated} from "expo-router/build/useDeprecated";

export async function scheduleReminder(
    attribute: string,
    hours: number,
    message?: string
) {
    const id = `reminder-${attribute}`;
    console.log(`${new Date().getHours()}`);
    if (new Date().getHours() >= 22 || new Date().getHours() <= 6)
    {
        console.log("Reminder cancelled due to time of day");
        return;
    }

    // Cancel the previously scheduled reminder
    await Notifications.cancelScheduledNotificationAsync(id);
    // Schedule a new reminder
    await Notifications.scheduleNotificationAsync({
        identifier: id,
        content: {
            title: `${attribute} Reminder`,
            body: message ?? `Don't forget to log your ${attribute}!`,
            sound: true,
        },
        trigger: {
            type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
            seconds: hours * 3600,
            repeats: false,
            channelId: "reminders",
        },
    });
}

export async function cancelReminder(
    attribute: string
) {
    const id = `reminder-${attribute}`;
    await Notifications.cancelScheduledNotificationAsync(id);
}
/**
 * @internal
 * For testing purposes only.
 * Do not use in production.
 */
export async function scheduleTestReminder(
    attribute: string,
    hours: number,
    message?: string
) {
    const id = `reminder-${attribute}`;
    console.log(`${new Date().getHours()}`);
    if (new Date().getHours() >= 22 || new Date().getHours() <= 6)
    {
        console.log("Reminder cancelled due to time of day");
        return;
    }
    // Cancel the previously scheduled reminder
    await Notifications.cancelScheduledNotificationAsync(id);

    // Schedule a new reminder
    await Notifications.scheduleNotificationAsync({
        identifier: id,
        content: {
            title: `${attribute} Reminder`,
            body: message ?? `Don't forget to log your ${attribute}!`,
            sound: true,
        },
        trigger: {
            type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
            seconds: 5,
            repeats: false,
        },
    });
}