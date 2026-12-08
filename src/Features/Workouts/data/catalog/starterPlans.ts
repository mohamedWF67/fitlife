import type { WorkoutPlan } from '../../domain/entities/Workout';

export const starterPlans: WorkoutPlan[] = [
  {
    id: 'full-body', name: 'Full body foundations', goal: 'Stay active', level: 'Beginner', daysPerWeek: 3,
    exercises: [
      { exerciseId: 'squat', sets: 3, reps: 12 },
      { exerciseId: 'press', sets: 3, reps: 10 },
      { exerciseId: 'row', sets: 3, reps: 10 },
      { exerciseId: 'deadbug', sets: 2, reps: 12 },
    ],
  },
  {
    id: 'upper-body', name: 'Upper body strength', goal: 'Get stronger', level: 'Intermediate', daysPerWeek: 3,
    exercises: [
      { exerciseId: 'press', sets: 3, reps: 10 },
      { exerciseId: 'row', sets: 3, reps: 10 },
      { exerciseId: 'shoulder', sets: 3, reps: 10 },
    ],
  },
];
