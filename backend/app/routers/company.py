from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import CompanyProfile, Department, Employee, User
from app.schemas import (
    CompanyProfileOut,
    CompanyProfileUpdate,
    DepartmentCreate,
    DepartmentOut,
    DepartmentUpdate,
    EmployeeCreate,
    EmployeeOut,
    EmployeeUpdate,
)
from app.security import get_current_user, require_roles
from app.services import log_audit, next_sequence_code

router = APIRouter(prefix="/api", tags=["Company, Departments & Employees"])


@router.get("/company", response_model=CompanyProfileOut)
def get_company_profile(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    profile = db.get(CompanyProfile, 1)
    if profile is None:
        profile = CompanyProfile(id=1)
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return profile


@router.put("/company", response_model=CompanyProfileOut)
def update_company_profile(
    payload: CompanyProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    profile = db.get(CompanyProfile, 1)
    if profile is None:
        profile = CompanyProfile(id=1)
        db.add(profile)

    for field, value in payload.model_dump().items():
        setattr(profile, field, value)

    log_audit(
        db,
        user=current_user,
        action="UPDATE",
        entity_type="company_profile",
        entity_id=1,
        summary=f"Updated company profile for {profile.name}",
    )
    db.commit()
    db.refresh(profile)
    return profile


# --- Departments ---
@router.get("/departments", response_model=list[DepartmentOut])
def list_departments(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    depts = list(db.scalars(select(Department).order_by(Department.name)))
    counts = dict(
        db.execute(
            select(Employee.department_id, func.count(Employee.id))
            .where(Employee.department_id.is_not(None))
            .group_by(Employee.department_id)
        ).all()
    )
    result = []
    for d in depts:
        out = DepartmentOut.model_validate(d)
        out.employee_count = counts.get(d.id, 0)
        result.append(out)
    return result


@router.post("/departments", response_model=DepartmentOut, status_code=status.HTTP_201_CREATED)
def create_department(
    payload: DepartmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    if db.scalar(select(Department).where(Department.code == payload.code.upper())):
        raise HTTPException(status_code=400, detail="Department code already exists")
    dept = Department(
        code=payload.code.upper().strip(),
        name=payload.name.strip(),
        description=payload.description.strip(),
        budget=payload.budget,
    )
    db.add(dept)
    db.flush()
    log_audit(
        db,
        user=current_user,
        action="CREATE",
        entity_type="department",
        entity_id=dept.id,
        summary=f"Created department {dept.code} - {dept.name}",
    )
    db.commit()
    db.refresh(dept)
    out = DepartmentOut.model_validate(dept)
    out.employee_count = 0
    return out


@router.patch("/departments/{dept_id}", response_model=DepartmentOut)
def update_department(
    dept_id: int,
    payload: DepartmentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    dept = db.get(Department, dept_id)
    if dept is None:
        raise HTTPException(status_code=404, detail="Department not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(dept, field, value)
    log_audit(
        db,
        user=current_user,
        action="UPDATE",
        entity_type="department",
        entity_id=dept.id,
        summary=f"Updated department {dept.code} - {dept.name}",
    )
    db.commit()
    db.refresh(dept)
    count = db.scalar(select(func.count(Employee.id)).where(Employee.department_id == dept.id)) or 0
    out = DepartmentOut.model_validate(dept)
    out.employee_count = count
    return out


# --- Employees ---
def _serialize_employee(emp: Employee) -> EmployeeOut:
    out = EmployeeOut.model_validate(emp)
    out.department_name = emp.department.name if emp.department else None
    return out


@router.get("/employees", response_model=list[EmployeeOut])
def list_employees(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    employees = list(
        db.scalars(select(Employee).options(joinedload(Employee.department)).order_by(Employee.id))
    )
    results = []
    for emp in employees:
        out = _serialize_employee(emp)
        # Hide salary figures from staff role
        if current_user.role == "staff":
            out.salary = Decimal("0.00")
        results.append(out)
    return results


@router.post("/employees", response_model=EmployeeOut, status_code=status.HTTP_201_CREATED)
def create_employee(
    payload: EmployeeCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    if db.scalar(select(Employee).where(Employee.email == payload.email.strip())):
        raise HTTPException(status_code=400, detail="Employee email already exists")

    code = payload.employee_code.strip() or next_sequence_code(db, Employee, "employee_code", "EMP")
    emp = Employee(
        employee_code=code,
        full_name=payload.full_name.strip(),
        email=payload.email.strip(),
        phone=payload.phone.strip(),
        department_id=payload.department_id,
        job_title=payload.job_title.strip(),
        hire_date=payload.hire_date,
        salary=payload.salary,
        status=payload.status,
        address=payload.address.strip(),
        emergency_contact=payload.emergency_contact.strip(),
    )
    db.add(emp)
    db.flush()
    log_audit(
        db,
        user=current_user,
        action="CREATE",
        entity_type="employee",
        entity_id=emp.id,
        summary=f"Added employee {emp.employee_code} ({emp.full_name} - {emp.job_title})",
    )
    db.commit()
    emp = db.scalar(select(Employee).options(joinedload(Employee.department)).where(Employee.id == emp.id))
    return _serialize_employee(emp)


@router.patch("/employees/{emp_id}", response_model=EmployeeOut)
def update_employee(
    emp_id: int,
    payload: EmployeeUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    emp = db.scalar(select(Employee).options(joinedload(Employee.department)).where(Employee.id == emp_id))
    if emp is None:
        raise HTTPException(status_code=404, detail="Employee not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(emp, field, value)
    log_audit(
        db,
        user=current_user,
        action="UPDATE",
        entity_type="employee",
        entity_id=emp.id,
        summary=f"Updated employee {emp.employee_code} ({emp.full_name})",
    )
    db.commit()
    emp = db.scalar(select(Employee).options(joinedload(Employee.department)).where(Employee.id == emp_id))
    return _serialize_employee(emp)


@router.delete("/employees/{emp_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_employee(
    emp_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    emp = db.get(Employee, emp_id)
    if emp is None:
        raise HTTPException(status_code=404, detail="Employee not found")
    log_audit(
        db,
        user=current_user,
        action="DELETE",
        entity_type="employee",
        entity_id=emp.id,
        summary=f"Deleted employee {emp.employee_code} ({emp.full_name})",
    )
    db.delete(emp)
    db.commit()


@router.delete("/departments/{dept_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_department(
    dept_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    dept = db.get(Department, dept_id)
    if dept is None:
        raise HTTPException(status_code=404, detail="Department not found")
    emp_count = db.scalar(select(func.count(Employee.id)).where(Employee.department_id == dept_id)) or 0
    if emp_count > 0:
        raise HTTPException(status_code=400, detail="Reassign or remove employees from this department before deleting it")
    log_audit(
        db,
        user=current_user,
        action="DELETE",
        entity_type="department",
        entity_id=dept.id,
        summary=f"Deleted department {dept.code} - {dept.name}",
    )
    db.delete(dept)
    db.commit()
