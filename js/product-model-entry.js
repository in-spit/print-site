const container = document.querySelector("#product-model");
const loadingMessage = document.querySelector(".model-loading");

if (window.location.protocol === "file:") {
    loadingMessage.textContent = "OPEN THIS PAGE ON A WEB SERVER TO VIEW THE MODEL";
    loadingMessage.classList.add("model-error");
    container.setAttribute("aria-busy", "false");
} else {
    import("./product-model.js").catch((error) => {
        loadingMessage.textContent = "3D PREVIEW UNAVAILABLE";
        loadingMessage.classList.add("model-error");
        container.setAttribute("aria-busy", "false");
        console.error("Could not start the 3D preview.", error);
    });
}
