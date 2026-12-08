import { Briefcase, Award } from "lucide-react";

import { Input } from "@/components/ui/input";
import FormSection from "@/features/parent/components/onboarding/FormSection";
import FormField from "@/features/parent/components/onboarding/FormField";
import LabeledSelect, {
  type LabeledOption,
} from "@/features/teacher/components/onboarding/LabeledSelect";
import type {
  Step2ChangeHandler,
  Step2FormData,
} from "@/features/teacher/types/step2";

import AwardUpload from "@/features/teacher/components/onboarding/step2/AwardUpload";

export interface ExistingTeacherFile {
  id: string;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
}

interface Props {
  formData: Step2FormData;
  onChange: Step2ChangeHandler;

  awardFiles: File[];

  existingAwardFiles: ExistingTeacherFile[];

  onAwardChange: (files: File[]) => void;

  awardError?: string;
}

const REFERRED_BY_OPTIONS: LabeledOption[] = [
  { value: "website", label: "Website" },
  { value: "friend", label: "Friend" },
  { value: "social_media", label: "Social Media" },
  { value: "other", label: "Other" },
];

const EXPERIENCE_OPTIONS: LabeledOption[] = [
  { value: "0", label: "Less than 1 year" },
  { value: "1-3", label: "1-3 years" },
  { value: "3-5", label: "3-5 years" },
  { value: "5-10", label: "5-10 years" },
  { value: "10+", label: "10+ years" },
];

export default function ProfessionalBackgroundSection({
  formData,
  onChange,

  awardFiles,

  existingAwardFiles,

  onAwardChange,

  awardError,
}: Props) {
  return (
    <>
      <FormSection
        title="Professional background"
        description="Your teaching experience"
        icon={Briefcase}
      >
        <FormField label="Referred By" htmlFor="referredBy">
          <LabeledSelect
            id="referredBy"
            name="referredBy"
            value={formData.referredBy}
            placeholder="How did you hear about us?"
            options={REFERRED_BY_OPTIONS}
            onChange={onChange}
          />
        </FormField>

        <FormField label="Overall Teaching Experience" htmlFor="overallExperience">
          <LabeledSelect
            id="overallExperience"
            name="overallExperience"
            value={formData.overallExperience}
            placeholder="Select experience"
            options={EXPERIENCE_OPTIONS}
            onChange={onChange}
          />
        </FormField>

        <FormField label="Comfortable Language" htmlFor="comfortableLanguage">
          <Input
            id="comfortableLanguage"
            name="comfortableLanguage"
            placeholder="e.g. English, Hindi"
            value={formData.comfortableLanguage}
            onChange={onChange}
          />
        </FormField>

        <FormField
          label="Previous Schools / Institutes (optional)"
          htmlFor="schoolsTaught"
          helperText="Only places you taught in the past — where you teach now goes under Current work"
          fullWidth
        >
          <Input
            id="schoolsTaught"
            name="schoolsTaught"
            placeholder="Names, separated by commas"
            value={formData.schoolsTaught}
            onChange={onChange}
          />
        </FormField>
      </FormSection>

      <FormSection
        title="Awards"
        description="Upload any teaching or academic awards (optional)"
        icon={Award}
      >
        <AwardUpload
          files={awardFiles}
          existingFiles={existingAwardFiles}
          onChange={onAwardChange}
          error={awardError}
        />
      </FormSection>
    </>
  );
}
