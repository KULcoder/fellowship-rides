/* Temporary demo roster for testing (fictional names, public/campus addresses, pre-geocoded).
   Remove with the 测试工具 button before going public. */
import type { DriverOffer, RideRequest } from '../api/types'

export const DEMO_STUDENTS: RideRequest[] = [
  {
    "id": "demo-s1",
    "person": {
      "id": "demo-ps1",
      "name": "陈子轩",
      "phone": "858-555-0001",
      "gender": "M"
    },
    "pickup": {
      "address": "Revelle College, UC San Diego",
      "lat": 32.875378,
      "lng": -117.241852,
      "place_id": null,
      "status": "ok"
    },
    "note": ""
  },
  {
    "id": "demo-s2",
    "person": {
      "id": "demo-ps2",
      "name": "林雨桐",
      "phone": "858-555-0002",
      "gender": "F"
    },
    "pickup": {
      "address": "John Muir College, UC San Diego",
      "lat": 32.879135,
      "lng": -117.24309,
      "place_id": null,
      "status": "ok"
    },
    "note": ""
  },
  {
    "id": "demo-s3",
    "person": {
      "id": "demo-ps3",
      "name": "黄浩然",
      "phone": "858-555-0003",
      "gender": "M"
    },
    "pickup": {
      "address": "Thurgood Marshall College, UC San Diego",
      "lat": 32.88244,
      "lng": -117.240484,
      "place_id": null,
      "status": "ok"
    },
    "note": ""
  },
  {
    "id": "demo-s4",
    "person": {
      "id": "demo-ps4",
      "name": "周思琪",
      "phone": "858-555-0004",
      "gender": "F"
    },
    "pickup": {
      "address": "Earl Warren College, UC San Diego",
      "lat": 32.882244,
      "lng": -117.23412,
      "place_id": null,
      "status": "ok"
    },
    "note": ""
  },
  {
    "id": "demo-s5",
    "person": {
      "id": "demo-ps5",
      "name": "吴俊杰",
      "phone": "858-555-0005",
      "gender": "M"
    },
    "pickup": {
      "address": "Eleanor Roosevelt College, UC San Diego",
      "lat": 32.88514,
      "lng": -117.242876,
      "place_id": null,
      "status": "ok"
    },
    "note": ""
  },
  {
    "id": "demo-s6",
    "person": {
      "id": "demo-ps6",
      "name": "郑佳怡",
      "phone": "858-555-0006",
      "gender": "F"
    },
    "pickup": {
      "address": "Sixth College, UC San Diego",
      "lat": 32.880701,
      "lng": -117.242046,
      "place_id": null,
      "status": "ok"
    },
    "note": ""
  },
  {
    "id": "demo-s7",
    "person": {
      "id": "demo-ps7",
      "name": "王志远",
      "phone": "858-555-0007",
      "gender": "M"
    },
    "pickup": {
      "address": "Seventh College, UC San Diego",
      "lat": 32.88804,
      "lng": -117.242544,
      "place_id": null,
      "status": "ok"
    },
    "note": ""
  },
  {
    "id": "demo-s8",
    "person": {
      "id": "demo-ps8",
      "name": "冯晓雯",
      "phone": "858-555-0008",
      "gender": "F"
    },
    "pickup": {
      "address": "Eighth College, UC San Diego",
      "lat": 32.87267,
      "lng": -117.24246,
      "place_id": null,
      "status": "ok"
    },
    "note": ""
  },
  {
    "id": "demo-s9",
    "person": {
      "id": "demo-ps9",
      "name": "蒋一鸣",
      "phone": "858-555-0009",
      "gender": "M"
    },
    "pickup": {
      "address": "8650 Genesee Ave, San Diego, CA 92122, USA",
      "lat": 32.867743,
      "lng": -117.21534,
      "place_id": null,
      "status": "ok"
    },
    "note": ""
  },
  {
    "id": "demo-s10",
    "person": {
      "id": "demo-ps10",
      "name": "沈若溪",
      "phone": "858-555-0010",
      "gender": "F"
    },
    "pickup": {
      "address": "3550 Lebon Dr, San Diego, CA 92122, USA",
      "lat": 32.869627,
      "lng": -117.225382,
      "place_id": null,
      "status": "ok"
    },
    "note": ""
  },
  {
    "id": "demo-s11",
    "person": {
      "id": "demo-ps11",
      "name": "韩宇航",
      "phone": "858-555-0011",
      "gender": "M"
    },
    "pickup": {
      "address": "8775 Costa Verde Blvd, San Diego, CA 92122, USA",
      "lat": 32.869364,
      "lng": -117.216195,
      "place_id": null,
      "status": "ok"
    },
    "note": ""
  },
  {
    "id": "demo-s12",
    "person": {
      "id": "demo-ps12",
      "name": "杨可欣",
      "phone": "858-555-0012",
      "gender": "F"
    },
    "pickup": {
      "address": "9085 Judicial Dr, San Diego, CA 92122, USA",
      "lat": 32.87214,
      "lng": -117.203179,
      "place_id": null,
      "status": "ok"
    },
    "note": ""
  },
  {
    "id": "demo-s13",
    "person": {
      "id": "demo-ps13",
      "name": "朱文博",
      "phone": "858-555-0013",
      "gender": "M"
    },
    "pickup": {
      "address": "3878 Nobel Dr, San Diego, CA 92122, USA",
      "lat": 32.868958,
      "lng": -117.223825,
      "place_id": null,
      "status": "ok"
    },
    "note": ""
  },
  {
    "id": "demo-s14",
    "person": {
      "id": "demo-ps14",
      "name": "秦诗涵",
      "phone": "858-555-0014",
      "gender": "F"
    },
    "pickup": {
      "address": "8935 Towne Centre Dr, San Diego, CA 92122, USA",
      "lat": 32.867824,
      "lng": -117.206191,
      "place_id": null,
      "status": "ok"
    },
    "note": ""
  },
  {
    "id": "demo-s15",
    "person": {
      "id": "demo-ps15",
      "name": "许嘉豪",
      "phone": "858-555-0015",
      "gender": "M"
    },
    "pickup": {
      "address": "4150 Regents Park Row, La Jolla, CA 92037, USA",
      "lat": 32.873216,
      "lng": -117.217121,
      "place_id": null,
      "status": "ok"
    },
    "note": ""
  }
]

export const DEMO_DRIVERS: DriverOffer[] = [
  {
    "id": "demo-d1",
    "person": {
      "id": "demo-pd1",
      "name": "张伟",
      "phone": "619-555-0001",
      "gender": "M"
    },
    "start": {
      "address": "4545 La Jolla Village Dr, San Diego, CA 92122, USA",
      "lat": 32.871423,
      "lng": -117.21012,
      "place_id": null,
      "status": "ok"
    },
    "seats": 4,
    "seat_layout": [
      1,
      3
    ]
  },
  {
    "id": "demo-d2",
    "person": {
      "id": "demo-pd2",
      "name": "李静",
      "phone": "619-555-0002",
      "gender": "F"
    },
    "start": {
      "address": "3300 Nobel Dr, La Jolla, CA 92037, USA",
      "lat": 32.867948,
      "lng": -117.231758,
      "place_id": null,
      "status": "ok"
    },
    "seats": 4,
    "seat_layout": [
      1,
      3
    ]
  },
  {
    "id": "demo-d3",
    "person": {
      "id": "demo-pd3",
      "name": "刘洋",
      "phone": "619-555-0003",
      "gender": "M"
    },
    "start": {
      "address": "8250 Mira Mesa Blvd, San Diego, CA 92126, USA",
      "lat": 32.913857,
      "lng": -117.145708,
      "place_id": null,
      "status": "ok"
    },
    "seats": 4,
    "seat_layout": [
      1,
      3
    ]
  },
  {
    "id": "demo-d4",
    "person": {
      "id": "demo-pd4",
      "name": "赵敏",
      "phone": "619-555-0004",
      "gender": "F"
    },
    "start": {
      "address": "10606 Camino Ruiz, San Diego, CA 92126, USA",
      "lat": 32.910185,
      "lng": -117.144766,
      "place_id": null,
      "status": "ok"
    },
    "seats": 3,
    "seat_layout": [
      1,
      3
    ]
  },
  {
    "id": "demo-d5",
    "person": {
      "id": "demo-pd5",
      "name": "孙强",
      "phone": "619-555-0005",
      "gender": "M"
    },
    "start": {
      "address": "7330 Clairemont Mesa Blvd, San Diego, CA 92111, USA",
      "lat": 32.833558,
      "lng": -117.160758,
      "place_id": null,
      "status": "ok"
    },
    "seats": 4,
    "seat_layout": [
      1,
      3
    ]
  }
]
