import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";

import Layout from "../components/Layout.jsx";
import { db } from "../firebase.js";

import Step1Company from "./steps/Step1Company.jsx";
import Step2Directors from "./steps/Step2Directors.jsx";
import Step3Stakeholders from "./steps/Step3Stakeholders.jsx";
import Step4Secretary from "./steps/Step4Secretary.jsx";
import Step5Beneficial from "./steps/Step5Beneficial.jsx";
import Step6Office from "./steps/Step6Office.jsx";
import Step7Upload from "./steps/Step7Upload.jsx";
import Step8Review from "./steps/Step8Review.jsx";

import {
  validateStep1,
  validateStep6,
} from "../utils/registrationValidation.js";

import {
  getLocalRegistration,
  isFirebaseConfigured,
  saveLocalRegistration,
  setLastRegistrationId,
  withTimeout,
} from "../utils/firestoreSync.js";

const STEPS = [
  { number: 1, key: "company", label: "Company Registration" },
  { number: 2, key: "directors", label: "Directors" },
  { number: 3, key: "stakeholders", label: "Stakeholders" },
  { number: 4, key: "secretary", label: "Company Secretary" },
  { number: 5, key: "beneficial-ownership", label: "Beneficial Ownership" },
  { number: 6, key: "registered-office", label: "Registered Office" },
  { number: 7, key: "documents", label: "Document Upload" },
  { number: 8, key: "review", label: "Review & Submit" },
];

// Preserve useful local values when Firebase contains empty values.
function mergeSavedValues(localValue, cloudValue) {
  if (cloudValue === undefined || cloudValue === null || cloudValue === "") {
    return localValue ?? cloudValue;
  }

  if (Array.isArray(cloudValue)) {
    return cloudValue.length > 0 ? cloudValue : (localValue ?? cloudValue);
  }

  if (
    typeof cloudValue === "object" &&
    cloudValue !== null &&
    typeof localValue === "object" &&
    localValue !== null &&
    !Array.isArray(localValue)
  ) {
    const merged = { ...localValue };

    for (const key of Object.keys(cloudValue)) {
      merged[key] = mergeSavedValues(
        localValue[key],
        cloudValue[key]
      );
    }

    return merged;
  }

  return cloudValue;
}

export default function Register() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [formData, setFormData] = useState({});
  const [documents, setDocuments] = useState({});
  const [documentNames, setDocumentNames] = useState({});
  const [documentMeta, setDocumentMeta] = useState({});
  const [docMeta, setDocMeta] = useState({
    refNo: "",
    status: "draft",
  });

  const [currentStep, setCurrentStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [loadError, setLoadError] = useState("");
  const [toast, setToast] = useState(null);

  const formDataRef = useRef(formData);
  const autoSaveTimerRef = useRef(null);
  const toastTimerRef = useRef(null);

  useEffect(() => {
    formDataRef.current = formData;
  }, [formData]);

  const stepParam = searchParams.get("step");

  const activeStepNumber =
    (stepParam && STEPS.find((s) => s.key === stepParam)?.number) ||
    currentStep;

  useEffect(() => {
    if (id) {
      setLastRegistrationId(id);
    }
  }, [id]);

  // Load registration from Firebase and local storage.
  useEffect(() => {
    let cancelled = false;

    async function loadRegistration() {
      setLoading(true);
      setLoadError("");

      if (!id) {
        setLoadError("Registration ID is missing.");
        setLoading(false);
        return;
      }

      const localRecord = getLocalRegistration(id);

      function applyRecord(record) {
        const loadedFormData = record?.formData || {};

        formDataRef.current = loadedFormData;

        setDocMeta({
          refNo: record?.refNo || id,
          status: record?.status || "draft",
        });

        setFormData(loadedFormData);
        setDocuments(record?.documents || {});
        setDocumentNames(record?.documentNames || {});
        setDocumentMeta(record?.documentMeta || {});
      }

      // Local-only registration.
      if (!isFirebaseConfigured() || id.startsWith("local-")) {
        if (!cancelled) {
          if (localRecord) {
            applyRecord(localRecord);
          } else {
            setLoadError("Registration record not found.");
          }

          setLoading(false);
        }

        return;
      }

      try {
        if (!db) {
          throw new Error("Firebase database is not initialized.");
        }

        const snap = await withTimeout(
          getDoc(doc(db, "registrations", id)),
          15000,
          "Firestore load timed out. Please check your connection."
        );

        if (cancelled) return;

        if (!snap.exists()) {
          if (localRecord) {
            applyRecord(localRecord);
          } else {
            setLoadError("Registration record not found in Firebase.");
          }

          setLoading(false);
          return;
        }

        const cloudRecord = {
          id: snap.id,
          ...snap.data(),
        };

        // Merge local and cloud data instead of ignoring local values.
        const mergedRecord = {
          ...localRecord,
          ...cloudRecord,

          formData: mergeSavedValues(
            localRecord?.formData || {},
            cloudRecord.formData || {}
          ),

          documents: mergeSavedValues(
            localRecord?.documents || {},
            cloudRecord.documents || {}
          ),

          documentNames: mergeSavedValues(
            localRecord?.documentNames || {},
            cloudRecord.documentNames || {}
          ),

          documentMeta: mergeSavedValues(
            localRecord?.documentMeta || {},
            cloudRecord.documentMeta || {}
          ),
        };

        applyRecord(mergedRecord);

        // Keep the recovered data available locally.
        saveLocalRegistration(id, mergedRecord);
      } catch (err) {
        console.error("Registration loading failed:", err);

        if (cancelled) return;

        if (localRecord) {
          applyRecord(localRecord);

          showToast(
            "Loaded locally saved registration. Firebase could not be reached.",
            "info"
          );
        } else {
          setLoadError(
            `Could not load registration from Firebase: ${
              err?.message || "Unknown error"
            }`
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadRegistration();

    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }

      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  function showToast(message, type = "info") {
    setToast({ message, type });

    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }

    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 4000);
  }

  async function persistFormData(extraFields = {}) {
    if (!id) {
      throw new Error("Registration ID is missing.");
    }

    const currentFormData = formDataRef.current || {};

    const payload = {
      refNo: docMeta.refNo || id,
      status: docMeta.status || "draft",
      formData: currentFormData,
      companyName: currentFormData.companyName || "",
      companyType: currentFormData.companyType || "",
      ...extraFields,
    };

    // Save locally first.
    saveLocalRegistration(id, payload);

    if (!isFirebaseConfigured() || id.startsWith("local-")) {
      return { cloudSynced: false };
    }

    if (!db) {
      throw new Error("Firebase database is not initialized.");
    }

    await withTimeout(
      setDoc(
        doc(db, "registrations", id),
        {
          ...payload,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ),
      30000,
      "Cloud sync is taking too long. Your data is saved locally and will sync when the connection recovers."
    );

    return { cloudSynced: true };
  }

  function scheduleAutoSave() {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = setTimeout(async () => {
      try {
        await persistFormData();
      } catch (err) {
        console.error("Background auto-save failed:", err);
      }
    }, 800);
  }

  function handleFieldChange(field, value) {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };
      formDataRef.current = next;
      return next;
    });

    if (errors[field]) {
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy[field];
        return copy;
      });
    }
  }

  function handleFieldsChange(updates) {
    setFormData((prev) => {
      const next = { ...prev, ...updates };
      formDataRef.current = next;
      return next;
    });

    setErrors((prev) => {
      const copy = { ...prev };

      for (const key of Object.keys(updates)) {
        delete copy[key];
      }

      return copy;
    });
  }

  function goToStep(stepNumber) {
    const clamped = Math.max(1, Math.min(STEPS.length, stepNumber));

    setCurrentStep(clamped);

    const stepObj = STEPS.find((s) => s.number === clamped);

    if (stepObj) {
      setSearchParams({ step: stepObj.key });
    }
  }

  async function handleSaveDraft() {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    setSaving(true);

    try {
      const { cloudSynced } = await persistFormData({
        status: "draft",
      });

      setDocMeta((prev) => ({
        ...prev,
        status: "draft",
      }));

      showToast(
        cloudSynced
          ? "Draft saved successfully to Firebase."
          : "Draft saved locally.",
        "success"
      );
    } catch (err) {
      console.error("Draft save failed:", err);

      showToast(
        err?.message || "Draft saved locally, but Firebase sync failed.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveList(key, nextItems) {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    const nextFormData = {
      ...formDataRef.current,
      [key]: nextItems,
    };

    formDataRef.current = nextFormData;
    setFormData(nextFormData);

    try {
      await persistFormData();
    } catch (err) {
      console.error("List save failed:", err);

      showToast(
        err?.message || "Saved locally, but Firebase sync failed.",
        "error"
      );
    }
  }

  function validateCurrentStep() {
    if (activeStepNumber === 1) {
      const stepErrors = validateStep1(formDataRef.current);

      setErrors(stepErrors);

      if (Object.keys(stepErrors).length > 0) {
        showToast("Please complete all required fields", "error");
        return false;
      }
    }

    if (
      activeStepNumber === 2 &&
      (!formDataRef.current.directors ||
        formDataRef.current.directors.length === 0)
    ) {
      showToast("Add at least one director before continuing", "error");
      return false;
    }

    if (
      activeStepNumber === 3 &&
      (!formDataRef.current.stakeholders ||
        formDataRef.current.stakeholders.length === 0)
    ) {
      showToast("Add at least one stakeholder before continuing", "error");
      return false;
    }

    if (
      activeStepNumber === 4 &&
      (!formDataRef.current.secretaries ||
        formDataRef.current.secretaries.length === 0)
    ) {
      showToast("Add at least one company secretary before continuing", "error");
      return false;
    }

    if (
      activeStepNumber === 5 &&
      (!formDataRef.current.beneficialOwners ||
        formDataRef.current.beneficialOwners.length === 0)
    ) {
      showToast("Add at least one beneficial owner before continuing", "error");
      return false;
    }

    if (activeStepNumber === 6) {
      const stepErrors = validateStep6(formDataRef.current);

      setErrors(stepErrors);

      if (Object.keys(stepErrors).length > 0) {
        showToast("Please complete all required office address fields", "error");
        return false;
      }
    }

    return true;
  }

  async function handleContinue() {
    if (!validateCurrentStep()) return;

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    setSaving(true);

    try {
      const { cloudSynced } = await persistFormData();

      if (!cloudSynced) {
        showToast("Saved locally. Firebase is not connected.", "info");
      }

      if (activeStepNumber < STEPS.length) {
        goToStep(activeStepNumber + 1);
      } else {
        navigate(`/review/${id}`);
      }
    } catch (err) {
      console.error("Continue save failed:", err);

      showToast(
        err?.message ||
          "Could not save to Firebase. Please try again before continuing.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  }

  function handleBack() {
    if (activeStepNumber > 1) {
      goToStep(activeStepNumber - 1);
    }
  }

  const activeStepObj =
    STEPS.find((s) => s.number === activeStepNumber) || STEPS[0];

  function renderStepContent() {
    if (activeStepNumber === 1) {
      return (
        <Step1Company
          formData={formData}
          onFieldChange={handleFieldChange}
          onFieldsChange={handleFieldsChange}
          onFieldBlur={scheduleAutoSave}
          errors={errors}
          showToast={showToast}
        />
      );
    }

    if (activeStepNumber === 2) {
      return (
        <Step2Directors
          formData={formData}
          onSaveList={handleSaveList}
          showToast={showToast}
        />
      );
    }

    if (activeStepNumber === 3) {
      return (
        <Step3Stakeholders
          formData={formData}
          onSaveList={handleSaveList}
          showToast={showToast}
        />
      );
    }

    if (activeStepNumber === 4) {
      return (
        <Step4Secretary
          formData={formData}
          onSaveList={handleSaveList}
          showToast={showToast}
        />
      );
    }

    if (activeStepNumber === 5) {
      return (
        <Step5Beneficial
          formData={formData}
          onSaveList={handleSaveList}
          showToast={showToast}
        />
      );
    }

    if (activeStepNumber === 6) {
      return (
        <Step6Office
          formData={formData}
          onFieldChange={(field, value) => {
            handleFieldChange(field, value);

            if (
              field === "registeredOffice" ||
              field === "officeSameAsCompany"
            ) {
              setErrors({});
            }
          }}
          onFieldBlur={scheduleAutoSave}
          onEditCompanyAddress={() => goToStep(1)}
          errors={errors}
        />
      );
    }

    if (activeStepNumber === 7) {
      return (
        <Step7Upload
          registrationId={id}
          documents={documents}
          documentNames={documentNames}
          documentMeta={documentMeta}
          onDocumentUploaded={(key, url, name, meta) => {
            setDocuments((prev) => ({ ...prev, [key]: url }));
            setDocumentNames((prev) => ({ ...prev, [key]: name }));

            if (meta) {
              setDocumentMeta((prev) => ({ ...prev, [key]: meta }));
            }
          }}
          showToast={showToast}
        />
      );
    }

    if (activeStepNumber === 8) {
      return (
        <Step8Review
          registrationId={id}
          refNo={docMeta.refNo}
          formData={formData}
          documents={documents}
          documentNames={documentNames}
          documentMeta={documentMeta}
          showToast={showToast}
        />
      );
    }

    return (
      <div className="form-shell">
        <div className="glass">
          <h3>
            Step {activeStepObj.number}: {activeStepObj.label}
          </h3>

          <p className="muted">
            {activeStepObj.label} details for {docMeta.refNo || id}.
          </p>
        </div>
      </div>
    );
  }

  return (
    <Layout activeItem={activeStepObj.key}>
      {toast && (
        <div className="flash-wrap">
          <div className={`flash ${toast.type}`}>
            <span>{toast.message}</span>

            <button
              type="button"
              onClick={() => setToast(null)}
            >
              &times;
            </button>
          </div>
        </div>
      )}

      <div className="page-heading">
        <div>
          <h2>Company Registration</h2>

          <p className="muted">
            Reference: {docMeta.refNo || id}
          </p>
        </div>

        <span className="badge muted">
          {docMeta.status}
        </span>
      </div>

      <div className="steps step-chips">
        {STEPS.map((step) => {
          const stateClass =
            step.number === activeStepNumber
              ? "step-chip active"
              : step.number < activeStepNumber
                ? "step-chip done"
                : "step-chip";

          return (
            <button
              key={step.key}
              type="button"
              className={stateClass}
              onClick={() => goToStep(step.number)}
              disabled={saving || loading}
            >
              <span>{step.number}.</span>
              <span>{step.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="glass">
          <p className="muted">
            Loading registration...
          </p>
        </div>
      ) : loadError ? (
        <div className="notice">
          {loadError}
        </div>
      ) : (
        <>
          {renderStepContent()}

          <div className="form-shell">
            <div className="row between">
              <button
                type="button"
                className="btn"
                onClick={handleBack}
                disabled={activeStepNumber === 1 || saving}
              >
                Back
              </button>

              <div className="row">
                <button
                  type="button"
                  className="btn"
                  onClick={handleSaveDraft}
                  disabled={saving}
                >
                  {saving ? "Saving..." : "Save Draft"}
                </button>

                {activeStepNumber < STEPS.length && (
                  <button
                    type="button"
                    className="btn btn-gold"
                    onClick={handleContinue}
                    disabled={saving}
                  >
                    {saving ? "Saving..." : "Continue"}
                  </button>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </Layout>
  );
}