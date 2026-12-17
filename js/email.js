const contactForm = document.querySelector("#contact-form");
const statusMessage = document.querySelector("#form-status");
const submitButton = contactForm.querySelector('button[type="submit"]');

const emailJsConfig = {
    serviceId: "service_l7gi3m7",
    templateId: "template_wjadj6k",
    publicKey: "iqwPXpsWS4aFB6Lts",
    recipient: "inspirity5797@gmail.com"
};

const allowedModelExtensions = new Set([
    "3mf", "stl", "obj", "gltf", "glb", "ply", "fbx", "step", "stp",
    "iges", "igs", "amf", "3ds", "dae", "wrl", "x3d", "3dm", "blend"
]);
const modelFileInput = contactForm.elements.model_file;
const projectName = new URLSearchParams(window.location.search).get("project");
const quoteSubject = new URLSearchParams(window.location.search).get("subject");
const quoteDetails = new URLSearchParams(window.location.search).get("details");
const quoteEstimate = new URLSearchParams(window.location.search).get("estimate");

if (projectName) {
    contactForm.elements.subject.value = "3D printing quote";
    contactForm.elements.message.value = `Project: ${projectName.slice(0, 100)}\n\n`;
}

if (quoteSubject === "3D printing quote") {
    contactForm.elements.subject.value = "3D printing quote";
    const quoteLines = [
        quoteDetails ? `Quote details: ${quoteDetails}` : "",
        quoteEstimate ? `Estimated total: ${quoteEstimate}` : "",
        "",
        "Please tell me a little more about the model..."
    ].filter(Boolean);
    contactForm.elements.message.value = quoteLines.join("\n");
}

modelFileInput.addEventListener("change", () => {
    const file = modelFileInput.files[0];
    if (!file) return;

    const extension = file.name.split(".").pop().toLowerCase();
    if (!allowedModelExtensions.has(extension)) {
        modelFileInput.value = "";
        statusMessage.textContent = "PLEASE CHOOSE A SUPPORTED 3D MODEL FILE.";
        statusMessage.classList.add("is-error");
        return;
    }

    statusMessage.textContent = "";
    statusMessage.classList.remove("is-error");
});

contactForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    statusMessage.textContent = "SENDING YOUR MESSAGE...";
    statusMessage.classList.remove("is-error");
    submitButton.disabled = true;
    submitButton.setAttribute("aria-busy", "true");

    const formData = new FormData(contactForm);
    formData.append("to_email", emailJsConfig.recipient);
    formData.append("service_id", emailJsConfig.serviceId);
    formData.append("template_id", emailJsConfig.templateId);
    formData.append("user_id", emailJsConfig.publicKey);

    try {
        const response = await fetch("https://api.emailjs.com/api/v1.0/email/send-form", {
            method: "POST",
            body: formData
        });

        if (!response.ok) {
            const details = await response.text();
            throw new Error(`EmailJS request failed (${response.status}): ${details}`);
        }

        contactForm.reset();
        statusMessage.textContent = "MESSAGE SENT. THANK YOU — I'LL BE IN TOUCH.";
    } catch (error) {
        statusMessage.textContent = `COULDN'T SEND RIGHT NOW. EMAIL ${emailJsConfig.recipient} INSTEAD.`;
        statusMessage.classList.add("is-error");
        console.error("Contact form submission failed.", error);
    } finally {
        submitButton.disabled = false;
        submitButton.removeAttribute("aria-busy");
    }
});
