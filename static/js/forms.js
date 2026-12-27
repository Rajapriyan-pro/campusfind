
/* -----------------------------------------
   FORM VALIDATION AND SUBMISSION
------------------------------------------ */

const ENDPOINTS = {
    lost: "/api/lost-items",
    found: "/api/found-items",
    claim: "/api/claims",
    register: "/api/register",
    login: "/api/login"
};


// Display validation errors
function setError(field, text) {
    const label = field.closest("label");

    if (!label) return;

    label.querySelector(".error")?.remove();
    field.setAttribute("aria-invalid", Boolean(text));

    if (text) {
        const error = document.createElement("span");
        error.className = "error";
        error.textContent = text;
        label.appendChild(error);
    }
}


// Validate individual fields
function check(field, form) {
    const value = field.value.trim();
    const file = field.files?.[0];

    if (field.required && !value) {
        return "This field is required.";
    }

    if (
        field.type === "email" &&
        value &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
    ) {
        return "Enter a valid email.";
    }

    if (
        field.dataset.min &&
        value.length < Number(field.dataset.min)
    ) {
        return `Use at least ${field.dataset.min} characters.`;
    }

    if (
        field.name === "confirm_password" &&
        field.value !== form.elements.password.value
    ) {
        return "Passwords do not match.";
    }

    if (
        field.type === "date" &&
        value &&
        value > new Date().toISOString().slice(0, 10)
    ) {
        return "Date cannot be in the future.";
    }

    // Validate uploaded image
    if (
        file &&
        (
            !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
            file.size > 5 * 1024 * 1024
        )
    ) {
        return "Choose a JPG, PNG or WebP image under 5 MB.";
    }

    return "";
}


// -----------------------------------------
// HANDLE ALL FORMS
// -----------------------------------------

$$("form[data-form]").forEach((form) => {

    const type = form.dataset.form;

    const fields = form.querySelectorAll(
        "input:not([type=hidden]), select, textarea"
    );

    const message = form.querySelector(".message");
    const preview = form.querySelector(".preview");


    // IMAGE PREVIEW
    form.querySelector("input[type=file]")?.addEventListener(
        "change",
        (e) => {

            const file = e.target.files[0];
            const problem = check(e.target, form);

            setError(e.target, problem);

            if (preview) {
                preview.hidden = !file || Boolean(problem);

                if (!preview.hidden) {
                    preview.src = URL.createObjectURL(file);
                }
            }
        }
    );


    // CLEAR FORM
    form.addEventListener("reset", () => {

        fields.forEach((field) => {
            setError(field, "");
        });

        if (preview) {
            preview.hidden = true;
            preview.removeAttribute("src");
        }

        if (message) {
            message.textContent = "";
        }
    });


    // FORM SUBMISSION
    form.addEventListener("submit", async (e) => {

        e.preventDefault();

        let valid = true;

        fields.forEach((field) => {

            const problem = check(field, form);

            setError(field, problem);

            if (problem) {
                valid = false;
            }
        });

        if (!valid) {
            toast("Please fix the highlighted fields.", false);
            return;
        }

        const button = form.querySelector("[type=submit]");

        if (button) {
            button.disabled = true;
        }

        try {

            let reply;

            // REGISTER AND LOGIN
            if (type === "register" || type === "login") {

                const formData = Object.fromEntries(
                    new FormData(form)
                );

                reply = await api(ENDPOINTS[type], {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify(formData)
                });


                // ROLE-BASED LOGIN REDIRECTION
                if (type === "login") {

                    toast(reply.message || "Login successful!");

                    if (reply.role === "admin") {
                        window.location.href = "/admin.html";
                    }
                    else if (reply.role === "student") {
                        window.location.href = "/dashboard.html";
                    }
                    else {
                        toast(
                            "Login successful, but account role is missing.",
                            false
                        );
                    }

                    return;
                }
            }


            // REPORT LOST AND FOUND ITEMS
            else if (type === "lost" || type === "found") {

                const formData = new FormData(form);
                // Keep the existing input name while matching the Flask API field.
                if (formData.has("time")) {
                    formData.set("item_time", formData.get("time"));
                }

                reply = await api(ENDPOINTS[type], {
                    method: "POST",
                    body: formData
                });
            }


            // CLAIM
            else if (type === "claim") {
                const formData = new FormData(form);
                reply = await api(ENDPOINTS.claim, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        item_id: formData.get("item_id"),
                        private_answer: formData.get("private_detail")
                    })
                });
            }


            // SUCCESS
            const text = reply?.message || "Submitted successfully.";

            form.reset();

            if (message) {
                message.textContent = text;
            }

            toast(text);
            if (type === "claim") {
                $("#claim")?.close();
            }

        }
        catch (error) {

            const errorText = "Could not submit. " + error.message;

            if (message) {
                message.textContent = errorText;
            }

            toast(errorText, false);

        }
        finally {

            if (button) {
                button.disabled = false;
            }
        }

    });

});


// -----------------------------------------
// PASSWORD VISIBILITY TOGGLE
// -----------------------------------------

$$(".toggle").forEach((button) => {

    button.addEventListener("click", () => {

        const input = button.previousElementSibling;
        const show = input.type === "password";

        input.type = show ? "text" : "password";

        button.textContent = show
            ? "Hide password"
            : "Show password";

    });

});


// -----------------------------------------
// FORGOT PASSWORD
// -----------------------------------------

$("#forgot")?.addEventListener("click", () => {
    toast("Password reset needs the backend.", false);
});
