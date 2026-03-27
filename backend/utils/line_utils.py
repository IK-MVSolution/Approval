import requests

LINE_TOKEN = "YOUR_LINE_TOKEN"

def send_line_notification(message):
    headers = {"Authorization": f"Bearer {LINE_TOKEN}"}
    payload = {"message": message}
    requests.post("https://notify-api.line.me/api/notify", headers=headers, data=payload)
