
import os
import uuid
from difflib import SequenceMatcher
from functools import wraps

from flask import (
    Flask, abort, render_template, request,
    jsonify, session, redirect, url_for
)

from werkzeug.security import (
    generate_password_hash, check_password_hash
)
from werkzeug.utils import secure_filename
from mysql.connector import IntegrityError

from db import get_db_connection


# ==================================================
# FLASK CONFIGURATION
# ==================================================

app = Flask(__name__)

app.secret_key = os.environ.get(
    "SECRET_KEY",
    "campusfind-development-key"
)

app.config["MAX_CONTENT_LENGTH"] = 6 * 1024 * 1024
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"

UPLOAD_FOLDER = os.path.join(
    app.root_path, "static", "uploads"
)

os.makedirs(UPLOAD_FOLDER, exist_ok=True)

ALLOWED_EXTENSIONS = {"jpg", "jpeg", "png", "webp"}

PAGES = {
    "index", "report_lost", "report_found", "items",
    "item_details", "login", "register", "dashboard", "admin"
}


# ==================================================
# AUTHENTICATION DECORATORS
# ==================================================

def login_required(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        if "user_id" not in session:
            return jsonify({
                "message": "Please log in first."
            }), 401

        return function(*args, **kwargs)

    return wrapper


def admin_required(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        if "user_id" not in session:
            return jsonify({
                "message": "Please log in first."
            }), 401

        if session.get("role") != "admin":
            return jsonify({
                "message": "Admin access required."
            }), 403

        return function(*args, **kwargs)

    return wrapper


# ==================================================
# HELPER FUNCTIONS
# ==================================================

def allowed_file(filename):
    return (
        "." in filename
        and filename.rsplit(".", 1)[1].lower()
        in ALLOWED_EXTENSIONS
    )


def save_uploaded_image(file):
    if not file or not file.filename:
        return None

    if not allowed_file(file.filename):
        raise ValueError(
            "Only JPG, JPEG, PNG and WEBP images are allowed."
        )

    safe_filename = secure_filename(file.filename)
    extension = safe_filename.rsplit(".", 1)[1].lower()
    filename = f"{uuid.uuid4().hex}.{extension}"

    filepath = os.path.join(UPLOAD_FOLDER, filename)
    file.save(filepath)

    return f"uploads/{filename}"


def normalize(value):
    return str(value or "").strip().lower()


def convert_dates(data, fields):
    for field in fields:
        if data.get(field) is not None:
            data[field] = str(data[field])

    return data


def get_item_form_data():
    return {
        "item_name": request.form.get("item_name", "").strip(),
        "category": request.form.get("category", "").strip(),
        "brand": request.form.get("brand", "").strip(),
        "colour": request.form.get("colour", "").strip(),
        "description": request.form.get("description", "").strip(),
        "location": request.form.get("location", "").strip(),
        "item_date": request.form.get("item_date", "").strip(),
        "item_time": request.form.get("item_time", "").strip(),
        "private_detail": request.form.get(
            "private_detail", ""
        ).strip()
    }


def create_notification(cursor, user_id, title, message):
    cursor.execute(
        """
        INSERT INTO notifications
        (user_id, title, message)
        VALUES (%s, %s, %s)
        """,
        (user_id, title, message)
    )


# ==================================================
# SMART MATCHING
# ==================================================

def calculate_match_score(lost, found):
    weights = {
        "item_name": 25,
        "brand": 15,
        "colour": 15,
        "category": 15,
        "description": 20,
        "location": 10
    }

    total_score = 0
    available_weight = 0

    for field, weight in weights.items():
        lost_value = normalize(lost.get(field))
        found_value = normalize(found.get(field))

        if not lost_value or not found_value:
            continue

        available_weight += weight

        similarity = SequenceMatcher(
            None, lost_value, found_value
        ).ratio()

        total_score += similarity * weight

    if available_weight == 0:
        return 0

    return round(
        (total_score / available_weight) * 100
    )


# ==================================================
# PAGE ROUTES
# ==================================================

@app.route("/")
@app.route("/<page>.html")
def show_page(page="index"):
    if page not in PAGES:
        abort(404)

    if page == "dashboard":
        if "user_id" not in session:
            return redirect(
                url_for("show_page", page="login")
            )

    if page == "admin":
        if "user_id" not in session:
            return redirect(
                url_for("show_page", page="login")
            )

        if session.get("role") != "admin":
            abort(403)

    return render_template(f"{page}.html")


# ==================================================
# REGISTRATION
# ==================================================

@app.route("/api/register", methods=["POST"])
def register():
    data = request.get_json(silent=True) or {}

    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    student_id = str(data.get("student_id", "")).strip()
    password = str(data.get("password", ""))

    if not all([name, email, student_id, password]):
        return jsonify({
            "message": "All fields are required."
        }), 400

    if len(password) < 8:
        return jsonify({
            "message": "Password must contain at least 8 characters."
        }), 400

    hashed_password = generate_password_hash(password)

    conn = get_db_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            INSERT INTO users
            (name, email, student_id, password)
            VALUES (%s, %s, %s, %s)
            """,
            (name, email, student_id, hashed_password)
        )

        conn.commit()

        return jsonify({
            "message": "Registration successful!"
        }), 201

    except IntegrityError:
        conn.rollback()

        return jsonify({
            "message": "Email or student ID already exists."
        }), 409

    except Exception as error:
        conn.rollback()
        print("Registration error:", error)

        return jsonify({
            "message": "Registration failed."
        }), 500

    finally:
        cursor.close()
        conn.close()


# ==================================================
# LOGIN
# ==================================================

@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}

    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))

    if not email or not password:
        return jsonify({
            "message": "Email and password are required."
        }), 400

    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)

    try:
        cursor.execute(
            """
            SELECT id, name, email, password, role
            FROM users
            WHERE email = %s
            """,
            (email,)
        )

        user = cursor.fetchone()

        if not user or not check_password_hash(
            user["password"], password
        ):
            return jsonify({
                "message": "Invalid email or password."
            }), 401

        session.clear()
        session["user_id"] = user["id"]
        session["user_name"] = user["name"]
        session["role"] = user["role"]

        return jsonify({
            "message": "Login successful! Welcome, " + user["name"],
            "role": user["role"]
        }), 200

    except Exception as error:
        print("Login error:", error)

        return jsonify({
            "message": "Login failed."
        }), 500

    finally:
        cursor.close()
        conn.close()


# ==================================================
# REPORT LOST ITEM
# ==================================================

@app.route("/api/lost-items", methods=["POST"])
@login_required
def report_lost_item():
    data = get_item_form_data()

    required_fields = [
        "item_name", "category", "colour",
        "description", "location", "item_date",
        "private_detail"
    ]

    for field in required_fields:
        if not data[field]:
            return jsonify({
                "message": f"{field.replace('_', ' ').title()} is required."
            }), 400

    image_path = None

    try:
        image_path = save_uploaded_image(
            request.files.get("image")
        )
    except ValueError as error:
        return jsonify({"message": str(error)}), 400

    conn = get_db_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            INSERT INTO items
            (
                user_id, item_name, description, category,
                brand, colour, item_type, location, item_date,
                item_time, image_path, private_detail, status
            )
            VALUES (
                %s, %s, %s, %s, %s, %s, %s,
                %s, %s, %s, %s, %s, %s
            )
            """,
            (
                session["user_id"],
                data["item_name"],
                data["description"],
                data["category"],
                data["brand"],
                data["colour"],
                "lost",
                data["location"],
                data["item_date"],
                data["item_time"] or None,
                image_path,
                data["private_detail"],
                "pending"
            )
        )

        conn.commit()

        return jsonify({
            "message": "Lost item reported successfully!"
        }), 201

    except Exception as error:
        conn.rollback()

        if image_path:
            path = os.path.join(
                app.root_path, "static", image_path
            )
            if os.path.exists(path):
                os.remove(path)

        print("Lost item error:", error)

        return jsonify({
            "message": "Could not report lost item."
        }), 500

    finally:
        cursor.close()
        conn.close()


# ==================================================
# REPORT FOUND ITEM
# ==================================================

@app.route("/api/found-items", methods=["POST"])
@login_required
def report_found_item():
    data = get_item_form_data()

    required_fields = [
        "item_name", "category", "colour",
        "description", "location", "item_date",
        "private_detail"
    ]

    for field in required_fields:
        if not data[field]:
            return jsonify({
                "message": f"{field.replace('_', ' ').title()} is required."
            }), 400

    image_path = None

    try:
        image_path = save_uploaded_image(
            request.files.get("image")
        )
    except ValueError as error:
        return jsonify({"message": str(error)}), 400

    conn = get_db_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            INSERT INTO items
            (
                user_id, item_name, description, category,
                brand, colour, item_type, location, item_date,
                item_time, image_path, private_detail, status
            )
            VALUES (
                %s, %s, %s, %s, %s, %s, %s,
                %s, %s, %s, %s, %s, %s
            )
            """,
            (
                session["user_id"],
                data["item_name"],
                data["description"],
                data["category"],
                data["brand"],
                data["colour"],
                "found",
                data["location"],
                data["item_date"],
                data["item_time"] or None,
                image_path,
                data["private_detail"],
                "pending"
            )
        )

        conn.commit()

        return jsonify({
            "message": "Found item reported successfully!"
        }), 201

    except Exception as error:
        conn.rollback()

        if image_path:
            path = os.path.join(
                app.root_path, "static", image_path
            )
            if os.path.exists(path):
                os.remove(path)

        print("Found item error:", error)

        return jsonify({
            "message": "Could not report found item."
        }), 500

    finally:
        cursor.close()
        conn.close()


# ==================================================
# RECENT ITEMS - PUBLIC DATA ONLY
# ==================================================

@app.route("/api/recent-items", methods=["GET"])
def recent_items():
    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)

    try:
        cursor.execute(
            """
            SELECT
                id, item_name, description, category,
                brand, colour, item_type, location,
                item_date, item_time, image_path,
                status, created_at
            FROM items
            WHERE status = 'pending'
            ORDER BY created_at DESC
            LIMIT 8
            """
        )

        items = cursor.fetchall()

        for item in items:
            convert_dates(
                item, ["item_date", "item_time", "created_at"]
            )

        return jsonify(items), 200

    except Exception as error:
        print("Recent items error:", error)

        return jsonify({
            "message": "Could not load recent items."
        }), 500

    finally:
        cursor.close()
        conn.close()


# ==================================================
# STUDENT DASHBOARD
# ==================================================

@app.route("/api/dashboard", methods=["GET"])
@login_required
def dashboard():
    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)

    try:
        cursor.execute(
            """
            SELECT id, name, email, student_id, role
            FROM users
            WHERE id = %s
            """,
            (session["user_id"],)
        )

        user = cursor.fetchone()

        if not user:
            session.clear()

            return jsonify({
                "message": "User account not found."
            }), 404

        cursor.execute(
            """
            SELECT
                id, item_name, description, category,
                brand, colour, item_type, location,
                item_date, item_time, image_path,
                status, created_at
            FROM items
            WHERE user_id = %s
            ORDER BY created_at DESC
            """,
            (session["user_id"],)
        )

        items = cursor.fetchall()

        for item in items:
            convert_dates(
                item, ["item_date", "item_time", "created_at"]
            )

        return jsonify({
            "user": user,
            "items": items
        }), 200

    except Exception as error:
        print("Dashboard error:", error)

        return jsonify({
            "message": "Could not load dashboard."
        }), 500

    finally:
        cursor.close()
        conn.close()


# ==================================================
# SMART MATCHES
# ==================================================

@app.route("/api/smart-matches", methods=["GET"])
@login_required
def smart_matches():
    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)

    try:
        cursor.execute(
            """
            SELECT
                id, user_id, item_name, description,
                category, brand, colour, item_type,
                location, item_date, item_time,
                image_path, status
            FROM items
            WHERE status = 'pending'
            """
        )

        all_items = cursor.fetchall()

        own_items = [
            item for item in all_items
            if item["user_id"] == session["user_id"]
        ]

        other_items = [
            item for item in all_items
            if item["user_id"] != session["user_id"]
        ]

        matches = []

        for own in own_items:
            opposite_type = (
                "found" if own["item_type"] == "lost"
                else "lost"
            )

            for other in other_items:
                if other["item_type"] != opposite_type:
                    continue

                score = calculate_match_score(own, other)

                if score >= 50:
                    matches.append({
                        "my_item_id": own["id"],
                        "my_item_name": own["item_name"],
                        "item": {
                            "id": other["id"],
                            "item_name": other["item_name"],
                            "description": other["description"],
                            "category": other["category"],
                            "brand": other["brand"],
                            "colour": other["colour"],
                            "item_type": other["item_type"],
                            "location": other["location"],
                            "item_date": str(other["item_date"]),
                            "item_time": (
                                str(other["item_time"])
                                if other["item_time"] else None
                            ),
                            "image_path": other["image_path"]
                        },
                        "match_score": score
                    })

        matches.sort(
            key=lambda x: x["match_score"],
            reverse=True
        )

        return jsonify(matches[:30]), 200

    except Exception as error:
        print("Smart match error:", error)

        return jsonify({
            "message": "Could not calculate smart matches."
        }), 500

    finally:
        cursor.close()
        conn.close()


# ==================================================
# SUBMIT CLAIM - MANUAL ADMIN VERIFICATION
# ==================================================

@app.route("/api/claims", methods=["POST"])
@login_required
def submit_claim():
    data = request.get_json(silent=True) or {}

    try:
        item_id = int(data.get("item_id"))
    except (TypeError, ValueError):
        return jsonify({
            "message": "A valid item ID is required."
        }), 400

    private_answer = str(
        data.get("private_answer", "")
    ).strip()

    if not private_answer:
        return jsonify({
            "message": "Verification answer is required."
        }), 400

    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)

    try:
        cursor.execute(
            """
            SELECT id, user_id, item_type
            FROM items
            WHERE id = %s AND status = 'pending'
            """,
            (item_id,)
        )

        item = cursor.fetchone()

        if not item or item["item_type"] != "found":
            return jsonify({
                "message": "Found item not available."
            }), 404

        if item["user_id"] == session["user_id"]:
            return jsonify({
                "message": "You cannot claim your own item."
            }), 403

        cursor.execute(
            """
            SELECT id
            FROM claims
            WHERE item_id = %s AND claimant_id = %s
            """,
            (item_id, session["user_id"])
        )

        if cursor.fetchone():
            return jsonify({
                "message": "You have already claimed this item."
            }), 409

        cursor.execute(
            """
            INSERT INTO claims
            (
                item_id, claimant_id, private_answer,
                status, private_match
            )
            VALUES (%s, %s, %s, %s, %s)
            """,
            (
                item_id,
                session["user_id"],
                private_answer,
                "pending",
                None
            )
        )

        conn.commit()

        return jsonify({
            "message": "Claim submitted successfully. Waiting for admin verification."
        }), 201

    except Exception as error:
        conn.rollback()
        print("Claim error:", error)

        return jsonify({
            "message": "Could not submit claim."
        }), 500

    finally:
        cursor.close()
        conn.close()


# ==================================================
# MY CLAIMS
# ==================================================

@app.route("/api/my-claims", methods=["GET"])
@login_required
def my_claims():
    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)

    try:
        cursor.execute(
            """
            SELECT
                c.id AS claim_id,
                c.status,
                c.created_at,
                i.id AS item_id,
                i.item_name,
                i.category,
                i.brand,
                i.colour,
                i.location,
                i.image_path,
                i.item_type
            FROM claims c
            JOIN items i ON c.item_id = i.id
            WHERE c.claimant_id = %s
            ORDER BY c.created_at DESC
            """,
            (session["user_id"],)
        )

        claims = cursor.fetchall()

        for claim in claims:
            convert_dates(claim, ["created_at"])

        return jsonify(claims), 200

    except Exception as error:
        print("My claims error:", error)

        return jsonify({
            "message": "Could not load your claims."
        }), 500

    finally:
        cursor.close()
        conn.close()


# ==================================================
# ADMIN DASHBOARD DATA
# ==================================================

@app.route("/api/admin/dashboard", methods=["GET"])
@admin_required
def admin_dashboard():
    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)

    try:
        cursor.execute(
            """
            SELECT
                id, item_name, category, brand,
                colour, item_type, location, item_date,
                item_time, image_path, status, created_at
            FROM items
            ORDER BY created_at DESC
            """
        )

        items = cursor.fetchall()

        for item in items:
            convert_dates(
                item, ["item_date", "item_time", "created_at"]
            )

        cursor.execute(
            """
            SELECT
                c.id AS claim_id,
                c.item_id,
                c.claimant_id,
                c.status,
                c.private_match,
                c.created_at,
                i.item_name,
                i.category,
                i.location,
                u.name AS claimant_name,
                u.email AS claimant_email
            FROM claims c
            JOIN items i ON c.item_id = i.id
            JOIN users u ON c.claimant_id = u.id
            ORDER BY c.created_at DESC
            """
        )

        claims = cursor.fetchall()

        for claim in claims:
            convert_dates(claim, ["created_at"])

        return jsonify({
            "items": items,
            "claims": claims
        }), 200

    except Exception as error:
        print("Admin dashboard error:", error)

        return jsonify({
            "message": "Could not load admin dashboard."
        }), 500

    finally:
        cursor.close()
        conn.close()


# ==================================================
# ADMIN: VIEW CLAIM PRIVATE DETAILS
# ==================================================

@app.route(
    "/api/admin/claims/<int:claim_id>",
    methods=["GET"]
)
@admin_required
def admin_claim_details(claim_id):
    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)

    try:
        cursor.execute(
            """
            SELECT
                c.id AS claim_id,
                c.item_id,
                c.claimant_id,
                c.private_answer,
                c.private_match,
                c.status,
                c.created_at,
                i.item_name,
                i.category,
                i.brand,
                i.colour,
                i.location,
                i.private_detail,
                u.name AS claimant_name,
                u.email AS claimant_email,
                u.student_id AS claimant_student_id
            FROM claims c
            JOIN items i ON c.item_id = i.id
            JOIN users u ON c.claimant_id = u.id
            WHERE c.id = %s
            """,
            (claim_id,)
        )

        claim = cursor.fetchone()

        if not claim:
            return jsonify({
                "message": "Claim not found."
            }), 404

        convert_dates(claim, ["created_at"])

        return jsonify({"claim": claim}), 200

    except Exception as error:
        print("Admin claim details error:", error)

        return jsonify({
            "message": "Could not load claim details."
        }), 500

    finally:
        cursor.close()
        conn.close()


# ==================================================
# ADMIN: APPROVE OR REJECT CLAIM
# ALSO CREATES NOTIFICATIONS
# ==================================================

@app.route(
    "/api/admin/claims/<int:claim_id>",
    methods=["PATCH"]
)
@admin_required
def update_claim_status(claim_id):
    data = request.get_json(silent=True) or {}

    status = str(
        data.get("status", "")
    ).strip().lower()

    if status not in ["approved", "rejected"]:
        return jsonify({
            "message": "Status must be approved or rejected."
        }), 400

    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)

    try:
        cursor.execute(
            """
            SELECT id, item_id, claimant_id, status
            FROM claims
            WHERE id = %s
            FOR UPDATE
            """,
            (claim_id,)
        )

        claim = cursor.fetchone()

        if not claim:
            return jsonify({
                "message": "Claim not found."
            }), 404

        if claim["status"] != "pending":
            return jsonify({
                "message": "This claim has already been reviewed."
            }), 409

        if status == "approved":
            cursor.execute(
                """
                SELECT id, status
                FROM items
                WHERE id = %s
                FOR UPDATE
                """,
                (claim["item_id"],)
            )

            item = cursor.fetchone()

            if not item or item["status"] != "pending":
                return jsonify({
                    "message": "This item is no longer available."
                }), 409

        # Update selected claim
        cursor.execute(
            """
            UPDATE claims
            SET status = %s
            WHERE id = %s
            """,
            (status, claim_id)
        )

        if status == "approved":
            cursor.execute(
                """
                UPDATE items
                SET status = 'claimed'
                WHERE id = %s
                """,
                (claim["item_id"],)
            )

            # Find other pending claimants before rejecting them
            cursor.execute(
                """
                SELECT id, claimant_id
                FROM claims
                WHERE item_id = %s
                AND id != %s
                AND status = 'pending'
                """,
                (claim["item_id"], claim_id)
            )

            other_claims = cursor.fetchall()

            # Reject other pending claims
            cursor.execute(
                """
                UPDATE claims
                SET status = 'rejected'
                WHERE item_id = %s
                AND id != %s
                AND status = 'pending'
                """,
                (claim["item_id"], claim_id)
            )

            # Notify other claimants
            for other_claim in other_claims:
                create_notification(
                    cursor,
                    other_claim["claimant_id"],
                    "Claim Rejected",
                    "Your claim was rejected because another claim for this item was approved."
                )

        # Notify the selected claimant
        if status == "approved":
            create_notification(
                cursor,
                claim["claimant_id"],
                "Claim Approved",
                "Your claim has been approved by the admin."
            )
        else:
            create_notification(
                cursor,
                claim["claimant_id"],
                "Claim Rejected",
                "Your claim has been rejected by the admin."
            )

        conn.commit()

        return jsonify({
            "message": f"Claim {status} successfully. Notification created."
        }), 200

    except Exception as error:
        conn.rollback()
        print("Claim review error:", error)

        return jsonify({
            "message": "Could not update claim."
        }), 500

    finally:
        cursor.close()
        conn.close()


# ==================================================
# STUDENT NOTIFICATIONS
# ==================================================

@app.route("/api/notifications", methods=["GET"])
@login_required
def get_notifications():
    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)

    try:
        cursor.execute(
            """
            SELECT
                id, title, message, is_read, created_at
            FROM notifications
            WHERE user_id = %s
            ORDER BY created_at DESC
            """,
            (session["user_id"],)
        )

        notifications = cursor.fetchall()

        for notification in notifications:
            convert_dates(notification, ["created_at"])

        return jsonify(notifications), 200

    except Exception as error:
        print("Notification error:", error)

        return jsonify({
            "message": "Could not load notifications."
        }), 500

    finally:
        cursor.close()
        conn.close()


# ==================================================
# MARK ONE NOTIFICATION AS READ
# ==================================================

@app.route(
    "/api/notifications/<int:notification_id>/read",
    methods=["PATCH"]
)
@login_required
def mark_notification_read(notification_id):
    conn = get_db_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            UPDATE notifications
            SET is_read = TRUE
            WHERE id = %s AND user_id = %s
            """,
            (notification_id, session["user_id"])
        )

        if cursor.rowcount == 0:
            conn.rollback()

            return jsonify({
                "message": "Notification not found."
            }), 404

        conn.commit()

        return jsonify({
            "message": "Notification marked as read."
        }), 200

    except Exception as error:
        conn.rollback()
        print("Mark notification error:", error)

        return jsonify({
            "message": "Could not update notification."
        }), 500

    finally:
        cursor.close()
        conn.close()


# ==================================================
# MARK ALL NOTIFICATIONS AS READ
# ==================================================

@app.route(
    "/api/notifications/read-all",
    methods=["PATCH"]
)
@login_required
def mark_all_notifications_read():
    conn = get_db_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            UPDATE notifications
            SET is_read = TRUE
            WHERE user_id = %s AND is_read = FALSE
            """,
            (session["user_id"],)
        )

        conn.commit()

        return jsonify({
            "message": "All notifications marked as read."
        }), 200

    except Exception as error:
        conn.rollback()
        print("Read all notifications error:", error)

        return jsonify({
            "message": "Could not update notifications."
        }), 500

    finally:
        cursor.close()
        conn.close()


# ==================================================
# LOGOUT
# ==================================================

@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()

    return jsonify({
        "message": "Logged out successfully."
    }), 200


# ==================================================
# ERROR HANDLERS
# ==================================================

@app.errorhandler(404)
def page_not_found(error):
    return "Page not found.", 404


@app.errorhandler(403)
def forbidden(error):
    return "You do not have permission to access this page.", 403


@app.errorhandler(413)
def file_too_large(error):
    return jsonify({
        "message": "Image is too large. Maximum size is 6 MB."
    }), 413


# ==================================================
# RUN APPLICATION
# ==================================================

if __name__ == "__main__":
    app.run(debug=True)
