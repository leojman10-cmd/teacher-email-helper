const form = document.getElementById("emailForm");
const submitBtn = document.getElementById("submitBtn");
const resultBox = document.getElementById("result");
const draftText = document.getElementById("draftText");
const errorMsg = document.getElementById("errorMsg");
const creditsLeft = document.getElementById("creditsLeft");
const copyBtn = document.getElementById("copyBtn");
const mailtoBtn = document.getElementById("mailtoBtn");

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorMsg.classList.add("hidden");
  resultBox.classList.add("hidden");
  submitBtn.disabled = true;
  submitBtn.textContent = "Generating...";

  const payload = {
    code: document.getElementById("code").value.trim(),
    teacherName: document.getElementById("teacherName").value.trim(),
    className: document.getElementById("className").value.trim(),
    situation: document.getElementById("situation").value,
    facts: document.getElementById("facts").value.trim(),
    tone: document.getElementById("tone").value,
    personalNote: document.getElementById("personalNote").value.trim(),
  };

  try {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || "Something went wrong.");
    }

    draftText.textContent = data.draft;
    creditsLeft.textContent = `Credits left on this code: ${data.creditsLeft}`;
    resultBox.classList.remove("hidden");

    const subjectMatch = data.draft.match(/^Subject:\s*(.+)$/m);
    const subject = subjectMatch ? subjectMatch[1] : "";
    const body = data.draft.replace(/^Subject:.*\n+/m, "");
    mailtoBtn.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  } catch (err) {
    errorMsg.textContent = err.message;
    errorMsg.classList.remove("hidden");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Generate email";
  }
});

copyBtn.addEventListener("click", () => {
  navigator.clipboard.writeText(draftText.textContent);
  copyBtn.textContent = "Copied!";
  setTimeout(() => (copyBtn.textContent = "Copy"), 1500);
});
