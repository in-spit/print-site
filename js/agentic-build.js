(function () {
    document.documentElement.classList.add("js");

    var targets = Array.prototype.slice.call(document.querySelectorAll(".build-target"));
    var layer = document.querySelector(".agent-layer");
    var status = document.querySelector(".status-text");
    var counter = document.querySelector(".status-count");
    var colors = ["#ff525d", "#75e0bd", "#9d9aff", "#ffd166", "#ff8fc7", "#79d5f2", "#dbf276", "#ff9d67", "#b6a1ff", "#61e4df", "#ff6d9d", "#b3e889", "#f7ba70", "#8fb9ff"];
    var routeStyles = [
        { name: "side-sweep", x: 1, y: 0.12 },
        { name: "rising-curve", x: 0.18, y: -1 },
        { name: "cross-drift", x: -0.75, y: 0.68 },
        { name: "falling-curve", x: -0.2, y: 1 }
    ];
    var agentCount = colors.length;
    var agents = [];
    var queue = [];
    var jobs = [];
    var maxConcurrentJobs = 1;
    var lastRouteStyle = -1;
    var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    var buildFrame = 0;
    var complete = false;
    var buildDuration = parseFloat(window.getComputedStyle(document.documentElement).getPropertyValue("--build-duration"));
    var approachDuration = parseFloat(window.getComputedStyle(document.documentElement).getPropertyValue("--build-approach-duration"));

    function randomScreenPosition() {
        var point;
        var attempts = 0;
        while (!point && attempts < 200) {
            var candidate = {
                x: 8 + Math.random() * Math.max(1, window.innerWidth - 32),
                y: 8 + Math.random() * Math.max(1, window.innerHeight - 36)
            };
            var spaced = agents.every(function (agent) {
                var dx = candidate.x - agent.startX;
                var dy = candidate.y - agent.startY;
                return dx * dx + dy * dy >= 44 * 44;
            });
            if (spaced) point = candidate;
            attempts += 1;
        }
        return point || {
            x: 8 + Math.random() * Math.max(1, window.innerWidth - 32),
            y: 8 + Math.random() * Math.max(1, window.innerHeight - 36)
        };
    }

    for (var i = 0; i < agentCount; i += 1) {
        var cursor = document.createElement("span");
        cursor.className = "agent-cursor";
        cursor.style.setProperty("--agent-color", colors[i % colors.length]);
        cursor.textContent = "↖";
        layer.appendChild(cursor);
        var start = randomScreenPosition();
        agents.push({
            element: cursor,
            busy: false,
            index: i,
            startX: start.x,
            startY: start.y
        });
    }

    function updateStatus() {
        var active = jobs.length ? agentCount : 0;
        status.textContent = active ? "SWARM BUILDING ONE OBJECT" : (complete ? "BUILD COMPLETE" : "READY TO BUILD");
        counter.textContent = String(active).padStart(2, "0") + " / " + String(agentCount).padStart(2, "0");
    }

    function randomCursorPositions(rect, count) {
        var points = [];
        var minX = Math.max(-72, 11 - rect.left);
        var maxX = Math.min(rect.width + 72, window.innerWidth - 24 - rect.left);
        var minY = Math.max(-72, 3 - rect.top);
        var maxY = Math.min(rect.height + 72, window.innerHeight - 22 - rect.top);

        for (var i = 0; i < count; i += 1) {
            var point = null;
            var attempts = 0;
            var bestPoint;
            var bestDistance = -1;
            while (!point && attempts < 200) {
                var candidate = {
                    x: minX + Math.random() * Math.max(1, maxX - minX),
                    y: minY + Math.random() * Math.max(1, maxY - minY)
                };
                var nearestDistance = points.length ? Math.min.apply(null, points.map(function (existing) {
                    var dx = candidate.x - existing.x;
                    var dy = candidate.y - existing.y;
                    return dx * dx + dy * dy;
                })) : Infinity;
                if (nearestDistance > bestDistance) {
                    bestPoint = candidate;
                    bestDistance = nearestDistance;
                }
                if (nearestDistance >= 34 * 34) point = candidate;
                attempts += 1;
            }
            points.push(point || bestPoint || {
                x: minX + Math.random() * Math.max(1, maxX - minX),
                y: minY + Math.random() * Math.max(1, maxY - minY)
            });
        }

        return points;
    }

    function repositionIdleAgents() {
        agents.forEach(function (agent) {
            if (agent.busy) return;
            var start = randomScreenPosition();
            agent.startX = start.x;
            agent.startY = start.y;
        });
    }

    function positionAgent(job, now) {
        var rect = job.target.getBoundingClientRect();
        if (!rect.width || !rect.height) return;

        job.agents.forEach(function (agent, index) {
            var approachPoint = job.paths[0][index];
            var left = agent.startX;
            var top = agent.startY;

            if (now >= job.approachStartedAt && now < job.startedAt) {
                var agentApproachDuration = job.approachDuration * agent.approachFactor;
                var approach = Math.min(1, (now - job.approachStartedAt) / agentApproachDuration);
                var ease = approach * approach * (3 - 2 * approach);
                left += (rect.left + approachPoint.x - 8 - agent.startX) * ease;
                top += (rect.top + approachPoint.y - agent.startY) * ease;
            } else if (now >= job.startedAt) {
                var progress = Math.pow(job.progress, agent.speedPower);
                var inverse = 1 - progress;
                var from = job.paths[0][index];
                var control = job.controls[index];
                var to = job.paths[1][index];
                left = rect.left + inverse * inverse * from.x +
                    2 * inverse * progress * control.x + progress * progress * to.x - 8;
                top = rect.top + inverse * inverse * from.y +
                    2 * inverse * progress * control.y + progress * progress * to.y;
            }

            var width = agent.element.offsetWidth || 20;
            agent.element.style.left = Math.max(3, Math.min(window.innerWidth - width - 3, left)) + "px";
            agent.element.style.top = Math.max(3, Math.min(window.innerHeight - 22, top)) + "px";
        });
    }

    function queueBuildFrame() {
        if (!buildFrame && jobs.length) {
            buildFrame = window.requestAnimationFrame(animateBuilds);
        }
    }

    function animateBuilds(now) {
        buildFrame = 0;
        jobs.slice().forEach(function (job) {
            job.progress = Math.max(0, Math.min(1, (now - job.startedAt) / job.duration));
            positionAgent(job, now);
            if (job.progress >= 1) {
                job.target.classList.add("is-built");
                job.target.classList.remove("is-building");
                job.target.style.removeProperty("--build-delay");
                releaseAgent(job);
            }
        });
        queueBuildFrame();
    }

    function releaseAgent(job) {
        job.agents.forEach(function (agent) {
            var rect = agent.element.getBoundingClientRect();
            agent.startX = rect.left;
            agent.startY = rect.top;
            agent.element.classList.remove("is-active");
            agent.element.style.removeProperty("--agent-delay");
            agent.busy = false;
        });
        jobs = jobs.filter(function (activeJob) { return activeJob !== job; });
        startAgents();
    }

    function startBuild(team, target) {
        var now = window.performance.now();
        var delay = jobs.length * 6;
        var rect = target.getBoundingClientRect();
        var routeStyleIndex = Math.floor(Math.random() * routeStyles.length);
        if (routeStyleIndex === lastRouteStyle) {
            routeStyleIndex = (routeStyleIndex + 1 + Math.floor(Math.random() * (routeStyles.length - 1))) % routeStyles.length;
        }
        lastRouteStyle = routeStyleIndex;
        var routeStyle = routeStyles[routeStyleIndex];
        team.forEach(function (agent) {
            agent.busy = true;
            agent.approachFactor = 0.8 + Math.random() * 0.2;
            agent.speedPower = 0.85 + Math.random() * 0.3;
            agent.element.style.setProperty("--agent-delay", delay + "ms");
            agent.element.classList.add("is-active");
        });
        target.style.setProperty("--build-color", colors[team[0].index % colors.length]);
        target.style.setProperty("--build-delay", (delay + approachDuration) + "ms");
        target.classList.add("is-building");

        var paths = [
            randomCursorPositions(rect, team.length),
            randomCursorPositions(rect, team.length)
        ];
        var job = {
            agents: team,
            target: target,
            progress: 0,
            approachStartedAt: now + delay,
            startedAt: now + delay + approachDuration,
            approachDuration: approachDuration,
            duration: buildDuration,
            paths: paths,
            controls: team.map(function (agent, index) {
                var from = paths[0][index];
                var to = paths[1][index];
                var bend = 24 + Math.random() * 28;
                return {
                    x: (from.x + to.x) / 2 + routeStyle.x * bend + (Math.random() - 0.5) * bend * 0.45,
                    y: (from.y + to.y) / 2 + routeStyle.y * bend + (Math.random() - 0.5) * bend * 0.45
                };
            })
        };
        jobs.push(job);
        positionAgent(job, now);
    }

    function startAgents() {
        if (reducedMotion.matches) {
            while (queue.length) queue.shift().classList.add("is-built");
            complete = queue.length === 0;
            updateStatus();
            return;
        }

        while (queue.length && jobs.length < maxConcurrentJobs) {
            var team = agents.filter(function (agent) { return !agent.busy; });
            if (!team.length) break;
            var target = queue.shift();
            if (!target || target.classList.contains("is-built")) continue;
            startBuild(team, target);
        }
        queueBuildFrame();
        complete = queue.length === 0 && jobs.length === 0;
        updateStatus();
    }

    function queueVisibleTargets() {
        targets.forEach(function (target) {
            if (target.dataset.buildQueued || target.classList.contains("is-built")) return;
            var rect = target.getBoundingClientRect();
            if (rect.top >= window.innerHeight || rect.bottom <= 0) return;
            target.dataset.buildQueued = "true";
            queue.push(target);
        });
        startAgents();
    }

    var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
            var target = entry.target;
            if (!entry.isIntersecting || target.dataset.buildQueued || target.classList.contains("is-built")) return;
            target.dataset.buildQueued = "true";
            queue.push(target);
        });
        startAgents();
    }, { rootMargin: "0px 0px 8% 0px", threshold: 0.02 });

    targets.forEach(function (target) { observer.observe(target); });
    window.addEventListener("scroll", queueVisibleTargets, { passive: true });
    window.addEventListener("resize", function () {
        repositionIdleAgents();
        jobs.forEach(function (job) { positionAgent(job, window.performance.now()); });
        queueVisibleTargets();
    });
    queueVisibleTargets();
}());
