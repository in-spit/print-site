(function () {
    const form = document.querySelector("#quote-form");
    const fileInput = document.querySelector("#model-file");
    const uploadZone = document.querySelector("#upload-zone");
    const fileName = document.querySelector("#file-name");
    const fileSize = document.querySelector("#file-size");
    const fileStatus = document.querySelector("#file-status");
    const uploadTitle = document.querySelector("#upload-title");
    const uploadDetail = document.querySelector("#upload-detail");
    const estimatePrice = document.querySelector("#estimate-price");
    const estimateDetail = document.querySelector("#estimate-detail");
    const estimateLead = document.querySelector("#estimate-lead");
    const requestButton = document.querySelector("#request-button");
    const filamentSource = document.querySelector("#filament-source");
    const customColorPicker = document.querySelector("#custom-color-picker");
    const customColorInput = document.querySelector("#custom-color");
    const customColorValue = document.querySelector("#custom-color-value");
    let detectedPrintTimeHours = null;
    let geometryVolumeMm3 = null;
    let detectedSource = "MANUAL";

    const allowedExtensions = new Set([
        "3mf", "gcode", "stl", "obj", "gltf", "glb", "ply", "step", "stp", "amf", "3ds", "dae"
    ]);

    const previewColorMap = {
        natural: "#c9c0a7",
        black: "#17181a",
        white: "#e7e5df",
        green: "#176b29"
    };

    function selectedColorLabel() {
        const color = form.elements.color.value;
        if (color === "custom") return "CUSTOM " + customColorInput.value.toUpperCase();
        return color.toUpperCase();
    }

    function updateSelectedColor() {
        const color = form.elements.color.value;
        const hex = color === "custom" ? customColorInput.value : previewColorMap[color];
        customColorPicker.hidden = color !== "custom";
        customColorValue.textContent = customColorInput.value.toUpperCase();
        window.dispatchEvent(new CustomEvent("quote:color-selected", { detail: { color: hex } }));
        updateEstimate();
    }

    form.querySelectorAll('input[name="color"]').forEach((input) => {
        input.addEventListener("change", updateSelectedColor);
    });
    customColorInput.addEventListener("input", updateSelectedColor);

    function formatSize(bytes) {
        if (bytes < 1024) return bytes + " B";
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
        return (bytes / (1024 * 1024)).toFixed(1) + " MB";
    }

    async function setFile(file) {
        if (!file) return;
        const extension = file.name.split(".").pop().toLowerCase();

        if (!allowedExtensions.has(extension)) {
            fileInput.value = "";
            fileName.textContent = "Unsupported file";
            fileSize.textContent = "—";
            fileStatus.textContent = "PLEASE CHECK";
            fileStatus.classList.add("is-error");
            uploadTitle.textContent = "CHOOSE A SUPPORTED 3D MODEL";
            uploadDetail.textContent = "G-code or 3MF, STL, OBJ, GLB, STEP";
            return;
        }

        fileName.textContent = file.name;
        fileSize.textContent = formatSize(file.size);
        fileStatus.textContent = "ANALYZING";
        fileStatus.classList.remove("is-error");
        uploadTitle.textContent = "READING SLICE DATA";
        uploadDetail.textContent = file.name;
        window.dispatchEvent(new CustomEvent("quote:file-selected", { detail: { file } }));

        try {
            if (extension === "gcode") {
                const gcode = await file.text();
                applySlicerData(extractSlicerData(gcode), "G-CODE");
            } else if (extension === "3mf" && window.JSZip) {
                const zip = await JSZip.loadAsync(file);
                const gcodeData = await readGcodeFromArchive(zip);

                if (gcodeData) {
                    applySlicerData(gcodeData, "SLICER 3MF");
                } else {
                    const volumeMm3 = await estimateVolumeFrom3mf(zip);
                    if (volumeMm3) {
                        applyGeometryEstimate(volumeMm3, "UNSLICED 3MF");
                    } else {
                        applyNoDetectedData();
                    }
                }
            } else {
                applyNoDetectedData();
            }
        } catch (error) {
            fileStatus.textContent = "MANUAL NEEDED";
            fileStatus.classList.add("is-error");
            uploadTitle.textContent = "COULD NOT READ SLICE DATA";
            filamentSource.textContent = "MANUAL";
            console.error("Could not analyze the uploaded model.", error);
        }
    }

    async function readGcodeFromArchive(zip) {
        const candidates = [];
        zip.forEach((path, entry) => {
            if (!entry.dir && /\.(gcode|gco|gc)$/i.test(path)) candidates.push(entry);
        });

        if (!candidates.length) return null;

        const gcode = await candidates[0].async("text");
        return extractSlicerData(gcode);
    }

    function extractSlicerData(text) {
        const result = {};
        const grammagePatterns = [
            /;\s*(?:total\s*)?filament used\s*\[g\]\s*(?:=|:)?\s*(\d+(?:\.\d+)?)\s*/gi,
            /;\s*filament used\s*(?:=|:)\s*(\d+(?:\.\d+)?)\s*g?/gi,
            /;\s*(?:material|filament)[^\n]*?used[^\d]*(\d+(?:\.\d+)?)\s*g/gi
        ];

        for (const pattern of grammagePatterns) {
            const match = pattern.exec(text);
            if (match) {
                result.grams = Number(match[1]);
                break;
            }
        }

        const timeHeaderPatterns = [
            /;\s*estimated printing time(?: \([^)]*\))?\s*=\s*([^\r\n]+)/gi,
            /;\s*(?:total|print)[_\s-]*time\s*(?:=|:)\s*([^\r\n]+)/gi,
            /;\s*TIME\s*:\s*(\d+)/gi,
            /;\s*TIME\s*=\s*(\d+)/gi
        ];

        for (const pattern of timeHeaderPatterns) {
            const match = pattern.exec(text);
            if (match) {
                result.hours = parseTimeEstimate(match[1]);
                break;
            }
        }

        return result;
    }

    function parseTimeEstimate(value) {
        const raw = String(value).trim();
        if (/^\d+(?:\.\d+)?$/.test(raw)) return Number(raw) / 3600;

        let hours = 0;
        let minutes = 0;
        let seconds = 0;
        const hourMatch = raw.match(/(\d+(?:\.\d+)?)\s*h/i);
        const minuteMatch = raw.match(/(\d+(?:\.\d+)?)\s*m(?:in)?/i);
        const secondMatch = raw.match(/(\d+(?:\.\d+)?)\s*s/i);
        if (hourMatch) hours = Number(hourMatch[1]);
        if (minuteMatch) minutes = Number(minuteMatch[1]);
        if (secondMatch) seconds = Number(secondMatch[1]);
        if (!hourMatch && !minuteMatch && !secondMatch) return null;
        return hours + minutes / 60 + seconds / 3600;
    }

    async function estimateVolumeFrom3mf(zip) {
        const meshFiles = [];
        zip.forEach((path, entry) => {
            if (!entry.dir && /\.model$/i.test(path)) meshFiles.push(entry);
        });

        let totalVolume = 0;
        for (const entry of meshFiles) {
            const xmlText = await entry.async("text");
            if (!/<mesh[\s>]/i.test(xmlText)) continue;

            const xml = new DOMParser().parseFromString(xmlText, "application/xml");
            const vertices = [];
            xml.querySelectorAll("vertex").forEach((vertex) => {
                vertices.push({
                    x: Number(vertex.getAttribute("x")) || 0,
                    y: Number(vertex.getAttribute("y")) || 0,
                    z: Number(vertex.getAttribute("z")) || 0
                });
            });

            if (!vertices.length) continue;

            xml.querySelectorAll("triangle").forEach((triangle) => {
                const v1 = vertices[Number(triangle.getAttribute("v1"))];
                const v2 = vertices[Number(triangle.getAttribute("v2"))];
                const v3 = vertices[Number(triangle.getAttribute("v3"))];
                if (!v1 || !v2 || !v3) return;
                totalVolume += signedTriangleVolume(v1, v2, v3);
            });
        }

        return Math.abs(totalVolume) / 6;
    }

    function signedTriangleVolume(a, b, c) {
        return (a.x * (b.y * c.z - b.z * c.y)
            - a.y * (b.x * c.z - b.z * c.x)
            + a.z * (b.x * c.y - b.y * c.x));
    }

    function applySlicerData(data, source) {
        detectedSource = "SLICER";
        geometryVolumeMm3 = null;
        if (data.grams) {
            document.querySelector("#weight").value = Math.round(data.grams * 10) / 10;
            filamentSource.textContent = "SLICER";
        } else {
            filamentSource.textContent = "MANUAL";
        }

        detectedPrintTimeHours = data.hours || null;
        fileStatus.textContent = data.grams ? "SLICE DATA FOUND" : "MODEL ANALYZED";
        fileStatus.classList.remove("is-error");
        uploadTitle.textContent = data.grams ? "SLICER ESTIMATE FOUND" : "MODEL DATA FOUND";
        uploadDetail.textContent = source + " · " + (data.grams ? data.grams.toFixed(1) + " g" : "volume estimate");
        updateEstimate();
    }

    function applyGeometryEstimate(volumeMm3, source) {
        detectedSource = "CREALITY K2";
        geometryVolumeMm3 = volumeMm3;
        const infill = Number(document.querySelector("#infill").value);
        const effectiveVolume = volumeMm3 * (0.35 + infill / 100 * 0.65);
        const material = form.elements.material.value;
        const density = material === "asa" ? 1.07 : material === "petg" ? 1.27 : 1.24;
        const grams = effectiveVolume / 1000 * density;
        const quality = Number(document.querySelector("#quality").value);
        const qualityFactor = quality === 0.12 ? 1.35 : quality === 0.28 ? 0.82 : 1;
        const estimatedHours = effectiveVolume / 108000 * qualityFactor;

        document.querySelector("#weight").value = Math.max(1, Math.round(grams));
        detectedPrintTimeHours = estimatedHours;
        filamentSource.textContent = "CREALITY K2";
        fileStatus.textContent = "VOLUME ESTIMATE";
        fileStatus.classList.remove("is-error");
        uploadTitle.textContent = "K2 ESTIMATE GENERATED";
        uploadDetail.textContent = source + " · " + grams.toFixed(1) + " g";
        updateEstimate();
    }

    function applyNoDetectedData() {
        detectedSource = "MANUAL";
        geometryVolumeMm3 = null;
        detectedPrintTimeHours = null;
        filamentSource.textContent = "MANUAL";
        fileStatus.textContent = "MANUAL WEIGHT";
        uploadTitle.textContent = "ADD FILAMENT WEIGHT";
        uploadDetail.textContent = "G-code or sliced 3MF gives an exact estimate";
        updateEstimate();
    }

    function formatDuration(hours) {
        if (!hours || hours < 0) return "TIME UNKNOWN";
        const totalMinutes = Math.round(hours * 60);
        const durationHours = Math.floor(totalMinutes / 60);
        const durationMinutes = totalMinutes % 60;
        if (!durationHours) return durationMinutes + " min";
        return durationHours + "h " + String(durationMinutes).padStart(2, "0") + "m";
    }

    fileInput.addEventListener("change", () => setFile(fileInput.files[0]));

    ["dragenter", "dragover"].forEach((eventName) => {
        uploadZone.addEventListener(eventName, (event) => {
            event.preventDefault();
            uploadZone.classList.add("is-dragging");
        });
    });

    ["dragleave", "drop"].forEach((eventName) => {
        uploadZone.addEventListener(eventName, (event) => {
            event.preventDefault();
            uploadZone.classList.remove("is-dragging");
        });
    });

    uploadZone.addEventListener("drop", (event) => {
        if (event.dataTransfer.files.length) {
            setFile(event.dataTransfer.files[0]);
        }
    });

    document.querySelectorAll("[data-step]").forEach((button) => {
        button.addEventListener("click", () => {
            const quantity = document.querySelector("#quantity");
            const next = Math.min(100, Math.max(1, Number(quantity.value) + Number(button.dataset.step)));
            quantity.value = String(next);
            updateEstimate();
        });
    });

    function updateEstimate() {
        const quantity = Math.min(100, Math.max(1, Number(document.querySelector("#quantity").value) || 1));
        const infill = Number(document.querySelector("#infill").value);
        const material = form.elements.material.value;
        const finish = form.elements.finish.value;
        const supports = form.elements.supports.value;
        const quality = Number(document.querySelector("#quality").value);

        let weight = Math.min(5000, Math.max(1, Number(document.querySelector("#weight").value) || 1));

        if (geometryVolumeMm3) {
            const effectiveVolume = geometryVolumeMm3 * (0.35 + infill / 100 * 0.65);
            const density = material === "asa" ? 1.07 : material === "petg" ? 1.27 : 1.24;
            weight = Math.max(1, Math.round(effectiveVolume / 1000 * density));
            document.querySelector("#weight").value = weight;

            const qualityFactor = quality === 0.12 ? 1.35 : quality === 0.28 ? 0.82 : 1;
            detectedPrintTimeHours = effectiveVolume / 108000 * qualityFactor;
        }

        const basePrintHours = detectedPrintTimeHours || weight / 20 + 0.5;
        const supportPercentages = {
            none: { weight: 0, time: 0 },
            light: { weight: 0.10, time: 0.10 },
            standard: { weight: 0.20, time: 0.20 },
            heavy: { weight: 0.35, time: 0.35 }
        };
        const support = supportPercentages[supports];
        const supportWeight = Math.round(weight * support.weight);
        const supportTime = basePrintHours * support.time;
        const totalWeight = weight + supportWeight;
        const printHours = basePrintHours + supportTime;
        const finishPrice = finish === "sanded" ? 8 : finish === "painted" ? 18 : 0;
        const supportCost = (supportWeight * 0.03) + (supportTime * 0.05);

        const perItem = Math.max(
            5,
            (totalWeight * 0.03) + (printHours * 0.05) + finishPrice
        );
        const total = perItem * quantity;

        estimatePrice.textContent = total.toFixed(2);
        estimateDetail.textContent = quantity + " × " + totalWeight + " g " + material.toUpperCase()
            + " · SUPPORTS +" + (supportCost * quantity).toFixed(2) + "€";
        estimateLead.textContent = "EST. " + (quantity > 10 ? "10–14" : quantity > 3 ? "5–8" : "3–5") + " DAYS";

        const summary = [
            "Material: " + material.toUpperCase(),
            "Quantity: " + quantity,
            "Weight: " + totalWeight + " g",
            "Infill: " + infill + "%",
            "Print time: " + formatDuration(printHours),
            "Color: " + selectedColorLabel(),
            "Supports: " + supports,
            "Support cost: €" + (supportCost * quantity).toFixed(2),
            "Filament source: " + detectedSource,
            "Finish: " + finish
        ].join(" | ");
        const url = new URL("mail.html", window.location.href);
        url.searchParams.set("subject", "3D printing quote");
        url.searchParams.set("details", summary);
        url.searchParams.set("estimate", "€" + total.toFixed(2));
        requestButton.href = url.pathname.split("/").pop() + url.search;
    }

    form.addEventListener("input", (event) => {
        if (event.target.id === "weight") {
            geometryVolumeMm3 = null;
            detectedPrintTimeHours = null;
            detectedSource = "MANUAL";
            filamentSource.textContent = "MANUAL";
        }
        updateEstimate();
    });
    form.addEventListener("change", updateEstimate);
    updateEstimate();
}());
