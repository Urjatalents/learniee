"use client";

import Link from "next/link";
import { ArrowLeft, FileText, CreditCard, GraduationCap, Plus } from "lucide-react";

import { Input } from "@/components/ui/input";
import FormSection from "@/features/parent/components/onboarding/FormSection";
import FormField from "@/features/parent/components/onboarding/FormField";
import FormErrorBanner from "@/features/parent/components/onboarding/FormErrorBanner";
import OnboardingSubmitButton from "@/features/parent/components/onboarding/OnboardingSubmitButton";
import DocumentUpload from "@/features/teacher/components/onboarding/step3/DocumentUpload";
import { useTeacherStep3Form } from "@/features/teacher/hooks/useTeacherStep3Form";
import {
  DOCUMENT_SLOTS,
  MAX_ADDITIONAL_DEGREES,
  MAX_DEGREE_NAME_LENGTH,
  STEP3_ACCEPTED_TYPES,
  STEP3_MAX_FILE_SIZE_MB,
  type DocumentKey,
} from "@/features/teacher/types/step3";
import { PAN_LENGTH } from "@/features/teacher/utils/pan";

export default function TeacherStep3() {
  const {
    panCardNumber,
    setPanCardNumber,
    panError,
    validatePan,
    highestQualification,
    setHighestQualification,
    qualificationError,
    degrees,
    addDegree,
    removeDegree,
    updateDegree,
    handleDegreeFile,
    files,
    fileErrors,
    handleFileSelect,
    submitting,
    submitError,
    handleSubmit,
  } = useTeacherStep3Form();

  function renderDocument(key: DocumentKey) {
    const slot = DOCUMENT_SLOTS.find((item) => item.key === key);

    return (
      <div className="sm:col-span-2">
        <DocumentUpload
          id={`file-${key}`}
          label={`${slot?.label} *`}
          file={files[key]}
          error={fileErrors[key]}
          acceptedTypes={STEP3_ACCEPTED_TYPES}
          maxFileSizeMB={STEP3_MAX_FILE_SIZE_MB}
          onChange={(file) => handleFileSelect(key, file)}
        />
      </div>
    );
  }

  return (
    <>
      <div className="mb-8">
        <Link
          href="/teacher/onboarding/step2"
          className="inline-flex items-center gap-1 text-xs font-medium text-gray-400 hover:text-violet-600 mb-3"
        >
          <ArrowLeft className="size-3.5" />
          Back
        </Link>
        <h1 className="text-2xl font-bold text-gray-900">Documents</h1>
        <p className="text-sm text-gray-500 mt-1">
          Upload your documents so our team can verify your profile.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        <FormSection
          title="Proof documents"
          description="Required — PNG, JPG or PDF"
          icon={FileText}
        >
          {renderDocument("dobProof")}
          {renderDocument("addressProof")}
        </FormSection>

        <FormSection
          title="Degrees"
          description="Each degree needs a name and a photo — PNG, JPG or PDF"
          icon={GraduationCap}
        >
          <div className="sm:col-span-2">
            <FormField label="Highest qualification *" htmlFor="highestQualification">
              <Input
                id="highestQualification"
                placeholder="e.g. M.Sc Mathematics"
                maxLength={MAX_DEGREE_NAME_LENGTH}
                value={highestQualification}
                onChange={(e) => setHighestQualification(e.target.value)}
              />
            </FormField>
            {qualificationError && (
              <p className="text-xs text-red-600 mt-1">{qualificationError}</p>
            )}
          </div>
          {renderDocument("qualificationProof")}

          {degrees.map((degree, index) => (
            <div key={degree.id} className="sm:col-span-2 space-y-3 border-t border-gray-100 pt-4">
              <FormField label={`Degree ${index + 2} name *`} htmlFor={`degree-name-${degree.id}`}>
                <Input
                  id={`degree-name-${degree.id}`}
                  placeholder="e.g. B.Ed"
                  maxLength={MAX_DEGREE_NAME_LENGTH}
                  value={degree.name}
                  onChange={(e) => updateDegree(degree.id, { name: e.target.value, nameError: "" })}
                />
              </FormField>
              {degree.nameError && <p className="text-xs text-red-600">{degree.nameError}</p>}
              <DocumentUpload
                id={`degree-file-${degree.id}`}
                label="Degree photo *"
                file={degree.file}
                error={degree.fileError}
                acceptedTypes={STEP3_ACCEPTED_TYPES}
                maxFileSizeMB={STEP3_MAX_FILE_SIZE_MB}
                onChange={(file) => handleDegreeFile(degree.id, file)}
              />
              <button
                type="button"
                onClick={() => removeDegree(degree.id)}
                className="text-sm text-red-600 hover:text-red-700"
              >
                Remove degree
              </button>
            </div>
          ))}

          {degrees.length < MAX_ADDITIONAL_DEGREES && (
            <div className="sm:col-span-2">
              <button
                type="button"
                onClick={addDegree}
                className="inline-flex items-center gap-1 text-sm font-medium text-violet-600 hover:text-violet-700"
              >
                <Plus className="size-4" />
                Add another degree
              </button>
            </div>
          )}
        </FormSection>

        <FormSection title="Tax details" icon={CreditCard}>
          <div className="sm:col-span-2">
            <FormField label="PAN Card Number *" htmlFor="panCardNumber">
              <Input
                id="panCardNumber"
                name="panCardNumber"
                placeholder="AAAAA9999A"
                maxLength={PAN_LENGTH}
                autoComplete="off"
                value={panCardNumber}
                onChange={(e) => setPanCardNumber(e.target.value)}
                onBlur={() => panCardNumber && validatePan()}
              />
            </FormField>
            {panError && <p className="text-xs text-red-600 mt-1">{panError}</p>}
          </div>
          {renderDocument("panProof")}
        </FormSection>

        {submitError && <FormErrorBanner message={submitError} />}

        <OnboardingSubmitButton
          submitting={submitting}
          label="Submit"
          submittingLabel="Uploading..."
        />
      </form>
    </>
  );
}
