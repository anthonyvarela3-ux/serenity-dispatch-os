// Keep this catalog in sync with the Payroll site so task IDs have the same labels.
export const workTaskGroups = [
  {
    label: 'Vehicle maintenance',
    status: 'vehicle-maintenance',
    tasks: {
      'car-wash': 'Car wash',
      'interior-cleanup': 'Interior cleanup',
      sanitizing: 'Sanitizing',
      'oil-change': 'Oil change',
      'fuel-charge': 'Fueling or charging',
      'vehicle-inspection': 'Vehicle inspection',
      'tires-fluids': 'Tires or fluids',
      'equipment-check': 'Ramps, lifts or securements',
      'vehicle-service': 'Service or repairs',
      'other-maintenance': 'Other maintenance',
    },
  },
  {
    label: 'Shift and dispatch',
    status: 'assigned-work',
    tasks: {
      'shift-prep': 'Shift prep',
      'vehicle-move': 'Vehicle move or garage return',
      'route-planning': 'Route planning',
      'dispatch-call': 'Dispatch or office check-in',
      paperwork: 'Paperwork or logs',
      restocking: 'Restocking supplies',
      training: 'Training or meeting',
      'other-shift-work': 'Other shift work',
    },
  },
  {
    label: 'Break',
    status: 'break',
    tasks: {
      'meal-break': 'Meal break',
      'rest-break': 'Rest break',
    },
  },
];

export const workTasks = new Map(workTaskGroups.flatMap(({ status, tasks }) =>
  Object.entries(tasks).map(([id, label]) => [id, { status, label }])
));
