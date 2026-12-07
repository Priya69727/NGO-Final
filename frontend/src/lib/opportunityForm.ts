import type { ApplicationFormField, PeopleOpportunity } from '../services/peopleApi';

export function defaultApplicationFields(type: PeopleOpportunity['opportunityType']): ApplicationFormField[] {
  const educationFields: ApplicationFormField[] = type === 'Internship'
    ? [
      { key: 'college', label: 'College / university', type: 'text', required: true },
      { key: 'degree', label: 'Degree / course', type: 'text', required: true },
    ]
    : type === 'Job'
      ? [
        { key: 'degree', label: 'Qualification', type: 'text', required: true },
        { key: 'experienceYears', label: 'Years of experience', type: 'number', required: true },
      ]
      : [];
  return [
    ...educationFields,
    { key: 'skills', label: 'Skills, comma separated', type: 'text', required: true },
    {
      key: 'message',
      label: type === 'Volunteer' ? 'Why would you like to volunteer?' : 'Message',
      type: 'textarea',
      required: true,
    },
  ];
}

export function newApplicationField(): ApplicationFormField {
  return {
    key: `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    label: '',
    type: 'text',
    required: false,
  };
}
